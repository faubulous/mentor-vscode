import * as vscode from 'vscode';
import type { Quad } from '@rdfjs/types';
import {
	IriDocument,
	IriDocumentChecker,
	IriReport,
	IriShapeProblem,
	IriShapeReader,
	IriShapeSet,
	QuadIndex,
	Store,
	VocabularyRepository,
} from '@faubulous/mentor-rdf';
import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { ParserFactory } from '@src/languages/parser-factory';
import { IDocumentContextService } from '@src/services/document/document-context-service.interface';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { getPrefixDefinitions, PrefixMap } from '@src/utilities/tokens';
import { ShaclProfileSettingsService } from './shacl-profile-settings-service';
import { AUTHORING_PROFILES_SETTING, getAllReferencedShapeUris } from './shacl-validation-configuration';
import { ShapeGraphService } from './shape-graph-service';

/**
 * The IRI shapes read from one shape graph, with the state of the graph they were read in.
 */
interface ShapeGraphReading {
	/**
	 * The version of the graph in the store and the prefixes its templates were read with.
	 */
	readonly signature: string;

	/**
	 * The IRI shapes read from the graph.
	 */
	readonly shapes: IriShapeSet;

	/**
	 * The problems found in the IRI shapes of the graph.
	 */
	readonly problems: readonly IriShapeProblem[];
}

/**
 * Finds the shape graphs that apply to a document, as the authoring profiles that match it say.
 */
export interface ShapeGraphResolver {
	/**
	 * Gives the URIs of the shape graphs of the profiles that match a document.
	 * @param documentUri The document.
	 */
	getEffectiveShapeGraphs(documentUri: vscode.Uri): string[];
}

/**
 * Checks the IRIs of documents against the IRI shapes (`shx:iri`) of the authoring profiles that
 * match them.
 *
 * The shapes of a shape graph are read once per version of the graph in the store and kept, so a
 * check never parses a template. A check reads the statements of the document from the store,
 * after its context has loaded them: only those with the predicates the shapes read, through the
 * predicate index of the store. It is linear in their number.
 */
export class IriShapeService implements vscode.Disposable {
	/**
	 * The IRI shapes per shape graph URI.
	 */
	private readonly _readings = new Map<string, ShapeGraphReading>();

	/**
	 * The prefixes read from the sources of shape graphs that have no document context, with the
	 * version of the graph they were read for.
	 */
	private readonly _sourcePrefixes = new Map<string, { version: number; prefixes: PrefixMap }>();

	/**
	 * The reports of the last check of each document, by document URI.
	 */
	private readonly _reports = new Map<string, readonly IriReport[]>();

	private readonly _onDidChangeShapes = new vscode.EventEmitter<void>();

	/**
	 * Fires when the authoring profiles or the shape graphs change, so that the IRIs of open
	 * documents need to be checked again.
	 */
	readonly onDidChangeShapes = this._onDidChangeShapes.event;

	private readonly _disposables: vscode.Disposable[] = [];

	constructor(
		private readonly _store: Store,
		private readonly _vocabulary: VocabularyRepository,
		private readonly _contextService: IDocumentContextService,
		private readonly _resolver: ShapeGraphResolver,
		private readonly _shapeGraphs: ShapeGraphService,
		private readonly _profileSettings: ShaclProfileSettingsService
	) {
		this._disposables.push(
			this._onDidChangeShapes,
			this._shapeGraphs.onDidChangeShapeGraphs(() => this._onDidChangeShapes.fire()),
			vscode.workspace.onDidChangeConfiguration(e => {
				if (e.affectsConfiguration(AUTHORING_PROFILES_SETTING)) {
					this._onDidChangeShapes.fire();
				}
			})
		);
	}

	/**
	 * Checks the IRIs of a document against the IRI shapes of the profiles that match it.
	 * @param context The context of the document; its statements must be loaded.
	 * @returns The reports; none when no matching profile names IRIs.
	 */
	async checkDocument(context: IDocumentContext): Promise<readonly IriReport[]> {
		const key = context.uri.toString();
		const shapes = await this.getShapes(this._resolver.getEffectiveShapeGraphs(context.uri));

		if (shapes.isEmpty) {
			this._reports.delete(key);

			return [];
		}

		const document: IriDocument = {
			graph: new QuadIndex(this._readStatements(context.graphs, shapes.predicates)),
			prefixes: context.namespaces,
			base: context.baseIri,
		};

		const checker = new IriDocumentChecker(shapes, {
			getSuperClasses: classIri => this._vocabulary.getSuperClasses(undefined, classIri),
			isDefinedElsewhere: this._createDefinedTest(),
		});

		const reports = checker.check(document);

		this._reports.set(key, reports);

		return reports;
	}

	/**
	 * Gives the reports of the last check of a document.
	 * @param documentUri The document URI.
	 */
	getReports(documentUri: string): readonly IriReport[] {
		return this._reports.get(documentUri) ?? [];
	}

	/**
	 * Forgets the reports of a document, e.g. when it is closed.
	 * @param documentUri The document URI.
	 */
	clearReports(documentUri: string): void {
		this._reports.delete(documentUri);
	}

	/**
	 * Gives the IRI shapes of shape graphs, loading graphs that are not in the store yet.
	 * @param shapeGraphUris The shape graph URIs.
	 * @returns The shapes of all graphs together.
	 */
	async getShapes(shapeGraphUris: readonly string[]): Promise<IriShapeSet> {
		if (shapeGraphUris.length === 0) {
			return new IriShapeSet([]);
		}

		await this._shapeGraphs.ensureLoaded(shapeGraphUris);

		const readings = await Promise.all(shapeGraphUris.map(uri => this._readShapeGraph(uri)));

		return readings.length === 1
			? readings[0].shapes
			: new IriShapeSet(readings.flatMap(reading => reading.shapes.shapes));
	}

	/**
	 * Gives the problems in the IRI shapes of a document that is a shape graph of an authoring
	 * profile.
	 * @param context The context of the document.
	 * @returns The problems; none when no profile uses the document as a shape graph.
	 */
	async getShapeProblems(context: IDocumentContext): Promise<readonly IriShapeProblem[]> {
		const referenced = new Set(getAllReferencedShapeUris(this._profileSettings.getMergedSettings()));
		const graphUris = context.graphs.filter(graph => referenced.has(graph));
		const readings = await Promise.all(graphUris.map(graph => this._readShapeGraph(graph)));

		return readings.flatMap(reading => reading.problems);
	}

	/**
	 * Reads the IRI shapes of a shape graph, or gives those read before for the same version.
	 * @param graphUri The shape graph URI.
	 */
	private async _readShapeGraph(graphUri: string): Promise<ShapeGraphReading> {
		const version = this._store.getGraphVersion(graphUri);
		const prefixes = await this._getShapeGraphPrefixes(graphUri, version);
		const signature = `${version}\n${JSON.stringify(prefixes)}`;
		const cached = this._readings.get(graphUri);

		if (cached?.signature === signature) {
			return cached;
		}

		const { shapes, problems } = IriShapeReader.read(this._store.matchAll(graphUri, null, null, null, false), prefixes);
		const reading = { signature, shapes, problems };

		this._readings.set(graphUri, reading);

		return reading;
	}

	/**
	 * Gives the prefixes declared where a shape graph is written, which the paths in its templates
	 * use: those of its document context, or those read from its source.
	 * @param graphUri The shape graph URI.
	 * @param version The version of the graph in the store.
	 */
	private async _getShapeGraphPrefixes(graphUri: string, version: number): Promise<PrefixMap> {
		const context = Object.values(this._contextService.contexts).find(c => c.graphs.includes(graphUri));

		if (context) {
			return context.namespaces;
		}

		const cached = this._sourcePrefixes.get(graphUri);

		if (cached?.version === version) {
			return cached.prefixes;
		}

		const source = await this._shapeGraphs.readShapeSource(graphUri);
		const prefixes = source ? getPrefixDefinitions(ParserFactory.getLexer(RdfSyntax.Turtle).tokenize(source).tokens) : {};

		this._sourcePrefixes.set(graphUri, { version, prefixes });

		return prefixes;
	}

	/**
	 * Reads the statements of graphs with the given predicates, through the predicate index of the
	 * store. The check reads no others, so the rest of the document is not copied.
	 * @param graphs The graphs of the document.
	 * @param predicates The IRIs of the predicates the shapes read.
	 */
	private *_readStatements(graphs: string[], predicates: ReadonlySet<string>): Generator<Quad> {
		for (const predicate of predicates) {
			yield* this._store.matchAll(graphs, null, this._store.dataFactory.namedNode(predicate), null, false);
		}
	}

	/**
	 * Creates the test whether an IRI is described in any graph that is not an inference graph,
	 * the document's own included: its index holds only the statements the shapes read. The graphs
	 * are listed once, on the first test.
	 */
	private _createDefinedTest(): (iri: string) => boolean {
		let graphs: string[] | undefined;

		return iri => {
			graphs ??= this._store.getGraphs().filter(graph => !this._store.isInferenceGraph(graph));

			return this._vocabulary.hasSubject(graphs, iri);
		};
	}

	dispose(): void {
		for (const disposable of this._disposables) {
			disposable.dispose();
		}

		this._readings.clear();
		this._sourcePrefixes.clear();
		this._reports.clear();
	}
}
