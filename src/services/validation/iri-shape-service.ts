import * as vscode from 'vscode';
import type { Quad } from '@rdfjs/types';
import {
	IncrementalIriValidator,
	IriValidationResult,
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
interface ShapeGraphReport {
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
 * The validator of an open document, with the state of the document it holds.
 */
interface DocumentValidation {
	/**
	 * The shapes the validator validates against.
	 */
	readonly shapes: IriShapeSet;

	/**
	 * The graphs, prefixes and base of the document the validator was created for.
	 */
	readonly signature: string;

	/**
	 * The version of the graph of the document that the validator holds.
	 */
	version: number;

	/**
	 * The validator.
	 */
	readonly validator: IncrementalIriValidator;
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
 * Validates the IRIs of documents against the IRI shapes (`shx:iri`) of the authoring profiles that
 * match them.
 *
 * The shapes of a shape graph are read once per version of the graph in the store and kept, so a
 * validation never parses a template. The first validation of a document indexes the statements
 * its last load parsed, when its context kept them, or else reads them from the store: only those
 * with the predicates the shapes read, through the predicate index of the store. Later validations
 * apply the statements the last load changed ({@link IDocumentContext.graphChange}) and evaluate
 * the templates again only for the resources the change affects, so that a validation keeps up
 * with typing.
 */
export class IriShapeService implements vscode.Disposable {
	/**
	 * The IRI shapes per shape graph URI.
	 */
	private readonly _shapeGraphReports = new Map<string, ShapeGraphReport>();

	/**
	 * The prefixes read from the sources of shape graphs that have no document context, with the
	 * version of the graph they were read for.
	 */
	private readonly _sourcePrefixes = new Map<string, { version: number; prefixes: PrefixMap }>();

	/**
	 * The results of the last validation of each document, by document URI.
	 */
	private readonly _results = new Map<string, readonly IriValidationResult[]>();

	/**
	 * The validators of the documents validated so far, by document URI.
	 */
	private readonly _validations = new Map<string, DocumentValidation>();

	/**
	 * The shapes of several shape graphs together, by their URIs, so that the shapes of a document
	 * stay the same object as long as the graphs do not change.
	 */
	private readonly _mergedShapes = new Map<string, MergedShapes>();

	/**
	 * Tests whether an IRI is described in a graph of the store, for the validation in progress.
	 */
	private _isDefinedInStore: (iri: string) => boolean = () => false;

	private readonly _onDidChangeShapes = new vscode.EventEmitter<void>();

	/**
	 * Fires when the authoring profiles or the shape graphs change, so that the IRIs of open
	 * documents need to be validated again.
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
	 * Validates the IRIs of a document against the IRI shapes of the profiles that match it.
	 * @param context The context of the document; its statements must be loaded.
	 * @returns The results; none when no matching profile names IRIs.
	 */
	async validateDocument(context: IDocumentContext): Promise<readonly IriValidationResult[]> {
		const key = context.uri.toString();

		// Taken first, so that they are released whether they are used or not.
		const loaded = context.takeLoadedStatements();
		const shapes = await this.getShapes(this._resolver.getEffectiveShapeGraphs(context.uri));

		if (shapes.isEmpty) {
			this.clearValidationResults(key);

			return [];
		}

		this._isDefinedInStore = this._createDefinedTest();

		const results = this._getValidator(context, shapes, loaded).validate();

		this._results.set(key, results);

		return results;
	}

	/**
	 * Gives the validator of a document, brought up to the current state of its graph: the one of
	 * the last validation with the change of the last load applied, when that change starts at the
	 * state the validator holds, otherwise a new one, indexed from the statements the last load parsed when
	 * they are those of the current graph, else read from the store.
	 * @param context The context of the document.
	 * @param shapes The shapes that apply to it.
	 * @param loaded The statements the last load of the document parsed, if they were kept.
	 * @returns The validator.
	 */
	private _getValidator(context: IDocumentContext, shapes: IriShapeSet, loaded: DocumentLoadedStatements | undefined): IncrementalIriValidator {
		const key = context.uri.toString();
		const signature = JSON.stringify([context.graphs, context.namespaces, context.baseIri]);
		const version = context.graphs.length === 1 ? this._store.getGraphVersion(context.graphs[0]) : undefined;
		const validation = this._validations.get(key);

		if (validation && version !== undefined && validation.shapes === shapes && validation.signature === signature) {
			const change = context.graphChange;

			if (validation.version === version) {
				return validation.validator;
			}

			if (change && change.graphUri === context.graphs[0] && change.fromVersion === validation.version && change.toVersion === version) {
				validation.validator.update(change);
				validation.version = version;

				return validation.validator;
			}
		}

		const isCurrent = loaded !== undefined && version !== undefined && loaded.graphUri === context.graphs[0] && loaded.version === version;
		const statements = isCurrent ? loaded.quads : this._readStatements(context.graphs, shapes.predicates);

		const validator = new IncrementalIriValidator(shapes, {
			getSuperClasses: classIri => this._vocabulary.getSuperClasses(undefined, classIri),
			isDefinedElsewhere: iri => this._isDefinedInStore(iri),
		}, statements, context.namespaces, context.baseIri);

		if (version === undefined) {
			this._validations.delete(key);
		} else {
			this._validations.set(key, { shapes, signature, version, validator });
		}

		return validator;
	}

	/**
	 * Gives the results of the last validation of a document.
	 * @param documentUri The document URI.
	 */
	getValidationResults(documentUri: string): readonly IriValidationResult[] {
		return this._results.get(documentUri) ?? [];
	}

	/**
	 * Forgets the results of a document, e.g. when it is closed.
	 * @param documentUri The document URI.
	 */
	clearValidationResults(documentUri: string): void {
		this._results.delete(documentUri);
		this._validations.delete(documentUri);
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

		const parts = (await Promise.all(shapeGraphUris.map(uri => this._readShapeGraph(uri)))).map(report => report.shapes);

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
		const reports = await Promise.all(graphUris.map(graph => this._readShapeGraph(graph)));

		return reports.flatMap(report => report.problems);
	}

	/**
	 * Reads the IRI shapes of a shape graph, or gives those read before for the same version.
	 * @param graphUri The shape graph URI.
	 */
	private async _readShapeGraph(graphUri: string): Promise<ShapeGraphReport> {
		const version = this._store.getGraphVersion(graphUri);
		const prefixes = await this._getShapeGraphPrefixes(graphUri, version);
		const signature = `${version}\n${JSON.stringify(prefixes)}`;
		const cached = this._shapeGraphReports.get(graphUri);

		if (cached?.signature === signature) {
			return cached;
		}

		const { shapes, problems } = IriShapeReader.read(this._store.matchAll(graphUri, null, null, null, false), prefixes);
		const report = { signature, shapes, problems };

		this._shapeGraphReports.set(graphUri, report);

		return report;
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
	 * store. The validation reads no others, so the rest of the document is not copied.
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

		this._shapeGraphReports.clear();
		this._sourcePrefixes.clear();
		this._results.clear();
		this._validations.clear();
		this._mergedShapes.clear();
	}
}
