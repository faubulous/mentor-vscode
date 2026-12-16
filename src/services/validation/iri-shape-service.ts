import * as vscode from 'vscode';
import type { Quad } from '@rdfjs/types';
import {
	IncrementalIriChecker,
	IriReport,
	IriShapeProblem,
	IriShapeReader,
	IriShapeSet,
	Store,
	VocabularyRepository,
} from '@faubulous/mentor-rdf';
import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { ParserFactory } from '@src/languages/parser-factory';
import { IDocumentContextService } from '@src/services/document/document-context-service.interface';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { DocumentLoadedStatements } from '@src/services/document/document-loaded-statements';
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
 * The checker of an open document, with the state of the document it holds.
 */
interface DocumentCheck {
	/**
	 * The shapes the checker checks against.
	 */
	readonly shapes: IriShapeSet;

	/**
	 * The graphs, prefixes and base of the document the checker was created for.
	 */
	readonly signature: string;

	/**
	 * The version of the graph of the document that the checker holds.
	 */
	version: number;

	/**
	 * The checker.
	 */
	readonly checker: IncrementalIriChecker;
}

/**
 * The IRI shapes of several shape graphs together, with the shapes of each graph they were merged
 * from.
 */
interface MergedShapes {
	/**
	 * The shapes of each graph.
	 */
	readonly parts: readonly IriShapeSet[];

	/**
	 * The shapes of all graphs.
	 */
	readonly shapes: IriShapeSet;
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
 * check never parses a template. The first check of a document indexes the statements its last
 * load parsed, when its context kept them, or else reads them from the store: only those with the
 * predicates the shapes read, through the predicate index of the store. Later checks apply the statements the last load
 * changed ({@link IDocumentContext.graphChange}) and evaluate the templates again only for the
 * resources the change affects, so that a check keeps up with typing.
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

	/**
	 * The checkers of the documents checked so far, by document URI.
	 */
	private readonly _checks = new Map<string, DocumentCheck>();

	/**
	 * The shapes of several shape graphs together, by their URIs, so that the shapes of a document
	 * stay the same object as long as the graphs do not change.
	 */
	private readonly _mergedShapes = new Map<string, MergedShapes>();

	/**
	 * Tests whether an IRI is described in a graph of the store, for the check in progress.
	 */
	private _isDefinedInStore: (iri: string) => boolean = () => false;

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

		// Taken first, so that they are released whether they are used or not.
		const loaded = context.takeLoadedStatements();
		const shapes = await this.getShapes(this._resolver.getEffectiveShapeGraphs(context.uri));

		if (shapes.isEmpty) {
			this.clearReports(key);

			return [];
		}

		this._isDefinedInStore = this._createDefinedTest();

		const reports = this._getChecker(context, shapes, loaded).check();

		this._reports.set(key, reports);

		return reports;
	}

	/**
	 * Gives the checker of a document, brought up to the current state of its graph: the one of
	 * the last check with the change of the last load applied, when that change starts at the state
	 * the checker holds, otherwise a new one, indexed from the statements the last load parsed when
	 * they are those of the current graph, else read from the store.
	 * @param context The context of the document.
	 * @param shapes The shapes that apply to it.
	 * @param loaded The statements the last load of the document parsed, if they were kept.
	 * @returns The checker.
	 */
	private _getChecker(context: IDocumentContext, shapes: IriShapeSet, loaded: DocumentLoadedStatements | undefined): IncrementalIriChecker {
		const key = context.uri.toString();
		const signature = JSON.stringify([context.graphs, context.namespaces, context.baseIri]);
		const version = context.graphs.length === 1 ? this._store.getGraphVersion(context.graphs[0]) : undefined;
		const check = this._checks.get(key);

		if (check && version !== undefined && check.shapes === shapes && check.signature === signature) {
			const change = context.graphChange;

			if (check.version === version) {
				return check.checker;
			}

			if (change && change.graphUri === context.graphs[0] && change.fromVersion === check.version && change.toVersion === version) {
				check.checker.update(change);
				check.version = version;

				return check.checker;
			}
		}

		const isCurrent = loaded !== undefined && version !== undefined && loaded.graphUri === context.graphs[0] && loaded.version === version;
		const statements = isCurrent ? loaded.quads : this._readStatements(context.graphs, shapes.predicates);

		const checker = new IncrementalIriChecker(shapes, {
			getSuperClasses: classIri => this._vocabulary.getSuperClasses(undefined, classIri),
			isDefinedElsewhere: iri => this._isDefinedInStore(iri),
		}, statements, context.namespaces, context.baseIri);

		if (version === undefined) {
			this._checks.delete(key);
		} else {
			this._checks.set(key, { shapes, signature, version, checker });
		}

		return checker;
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
		this._checks.delete(documentUri);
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

		const parts = (await Promise.all(shapeGraphUris.map(uri => this._readShapeGraph(uri)))).map(reading => reading.shapes);

		if (parts.length === 1) {
			return parts[0];
		}

		const key = shapeGraphUris.join('\n');
		const merged = this._mergedShapes.get(key);

		if (merged && merged.parts.length === parts.length && merged.parts.every((part, index) => part === parts[index])) {
			return merged.shapes;
		}

		const shapes = new IriShapeSet(parts.flatMap(part => part.shapes));

		this._mergedShapes.set(key, { parts, shapes });

		return shapes;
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
		this._checks.clear();
		this._mergedShapes.clear();
	}
}
