import * as vscode from 'vscode';
import type { NamedNode, Quad, Term } from '@rdfjs/types';
import {
	ClassAncestry,
	CounterAllocator,
	IncrementalIriValidator,
	IriShape,
	IriShapeContext,
	IriValidationResult,
	IriShapeProblem,
	IriShapeReader,
	IriShapeSet,
	MintingGraph,
	RDFS,
	MintingResult,
	ResourceMinter,
	SH,
	MINT,
	Store,
	Uri,
} from '@faubulous/mentor-rdf';
import { ValidationSuppression } from '@src/services/core/configuration/validation-suppression';
import { IDocumentContextService } from '@src/services/document/document-context-service.interface';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { DocumentLoadedStatements } from '@src/services/document/document-loaded-statements';
import type { Range } from 'vscode-languageserver-types';
import { RdfDataFactory } from '@src/utilities/rdf';
import { getObjectLists, getTokenIndexAtPosition, getTokenRange, PrefixMap } from '@src/utilities/tokens';
import { ClearedValuesGraph } from './cleared-values-graph';
import { PropertyValue } from './property-value';
import { ResourceFix } from './resource-fix';
import { ResultShape } from './result-shape';
import { WorkspaceGraph } from './workspace-graph';
import { WorkspaceShapesGraphService } from './workspace-shapes-graph-service';

/**
 * The IRI shapes read from one shapes graph, with the state of the graph they were read in.
 */
interface ShapeGraphReport {
	/**
	 * The URI of the shapes graph.
	 */
	readonly graphUri: string;

	/**
	 * The version of the graph in the store, the prefixes its templates were read with and the
	 * shapes that were left out.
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
 * What the values of the resources of a document are generated with in one run.
 */
interface MintingRun {
	/**
	 * The shapes that apply to the document.
	 */
	readonly shapes: IriShapeSet;

	/**
	 * The statements of the document the shapes read, its prefixes and base, and the class
	 * hierarchy of the workspace graph.
	 */
	readonly context: IriShapeContext;

	/**
	 * The class hierarchy of the workspace graph.
	 */
	readonly classAncestry: ClassAncestry;

	/**
	 * Allocates the numbers of counters over the workspace graph, each once in the run.
	 */
	readonly allocator: CounterAllocator;
}

/**
 * Validates the IRIs of documents against the IRI shapes (`mint:iri`) of the shapes graphs of the
 * workspace that apply to them, less the shapes the repository configuration excludes. Collisions
 * and super classes are looked up in the workspace graph and the document's own graphs.
 *
 * The shapes of a shapes graph are read once per version of the graph in the store and kept, so a
 * validation never parses a template. The first validation of a document indexes the statements
 * its last load parsed, when its context kept them, or else reads them from the store: only those
 * with the predicates the shapes read, through the predicate index of the store. Later validations
 * apply the statements the last load changed ({@link IDocumentContext.graphChange}) and evaluate
 * the templates again only for the resources the change affects, so that a validation keeps up
 * with typing.
 */
export class IriShapeService implements vscode.Disposable {
	/**
	 * The IRI shapes per shapes graph URI and excluded shapes.
	 */
	private readonly _shapeGraphReports = new Map<string, ShapeGraphReport>();

	/**
	 * The results of the last validation of each document, by document URI.
	 */
	private readonly _results = new Map<string, readonly IriValidationResult[]>();

	/**
	 * The validators of the documents validated so far, by document URI.
	 */
	private readonly _validations = new Map<string, DocumentValidation>();

	/**
	 * The shapes of several shapes graphs together, by their URIs and excluded shapes, so that the shapes of a document
	 * stay the same object as long as the graphs do not change.
	 */
	private readonly _mergedShapes = new Map<string, MergedShapes>();

	/**
	 * The statements the validation in progress reads besides those of the document: the workspace
	 * graph, for collisions and super classes. Scoped to the graphs of each validation, so that the
	 * validators kept for the documents read the current ones.
	 */
	private readonly _workspaceGraph: WorkspaceGraph;

	private readonly _onDidChangeShapes = new vscode.EventEmitter<void>();

	/**
	 * Fires when the repository configuration or the shapes graphs change, so that the IRIs of
	 * open documents need to be validated again.
	 */
	readonly onDidChangeShapes = this._onDidChangeShapes.event;

	private readonly _disposables: vscode.Disposable[] = [];

	constructor(
		private readonly _store: Store,
		private readonly _contextService: IDocumentContextService,
		private readonly _workspaceShapes: WorkspaceShapesGraphService
	) {
		this._workspaceGraph = new WorkspaceGraph(_store);

		this._disposables.push(
			this._onDidChangeShapes,
			this._workspaceShapes.onDidChange(() => this._onDidChangeShapes.fire())
		);
	}

	/**
	 * Validates the IRIs of a document against the IRI shapes of the shapes graphs that apply to it.
	 * @param context The context of the document; its statements must be loaded.
	 * @returns The results, less those the repository configuration suppresses and with the
	 * severities it overrides; none when no applying shapes graph names IRIs, and none for a
	 * document that is excluded as data.
	 */
	async validateDocument(context: IDocumentContext): Promise<readonly IriValidationResult[]> {
		// Taken first, so that they are released whether they are used or not.
		const loaded = context.takeLoadedStatements();

		return this._validate(context, shapes => this._getValidator(context, shapes, loaded));
	}

	/**
	 * Validates the IRIs of a document that is not open in an editor, as the workspace-wide check
	 * of `index.diagnoseFiles` does: the validator reads the statements from the store and is not
	 * kept, since the document is not edited.
	 * @param context The context of the document.
	 * @returns The results, as {@link validateDocument} gives them.
	 */
	async validateUnopenedDocument(context: IDocumentContext): Promise<readonly IriValidationResult[]> {
		this._validations.delete(context.uri.toString());

		return this._validate(context, shapes => this._createValidator(context, shapes, this._readStatements(context.graphs, shapes.predicates)));
	}

	/**
	 * Validates the IRIs of a document with a validator, and keeps the results.
	 * @param context The context of the document.
	 * @param getValidator Gives the validator of the document for the shapes that apply to it.
	 */
	private _validate(context: IDocumentContext, getValidator: (shapes: IriShapeSet) => IncrementalIriValidator): readonly IriValidationResult[] {
		const key = context.uri.toString();
		const applying = this._workspaceShapes.getApplyingShapes(context);
		const shapes = this.getShapes(applying?.shapesGraphs ?? [], applying?.excludedShapes);

		if (shapes.isEmpty) {
			this.clearValidationResults(key);

			return [];
		}

		this._scopeWorkspaceGraph(context);

		const results = applySuppressions(getValidator(shapes).validate(), applying?.suppressions ?? []);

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
		const validator = this._createValidator(context, shapes, statements);

		if (version === undefined) {
			this._validations.delete(key);
		} else {
			this._validations.set(key, { shapes, signature, version, validator });
		}

		return validator;
	}

	/**
	 * Creates a validator of a document that looks up collisions and super classes in the workspace
	 * graph of the validation in progress.
	 * @param context The context of the document.
	 * @param shapes The shapes that apply to it.
	 * @param statements The statements of the document the shapes read.
	 */
	private _createValidator(context: IDocumentContext, shapes: IriShapeSet, statements: Iterable<Quad>): IncrementalIriValidator {
		return new IncrementalIriValidator(shapes, { workspaceGraph: this._workspaceGraph }, statements, context.namespaces, context.baseIri);
	}

	/**
	 * Gives the IRI shapes and value shapes that apply to a document, less those the repository
	 * configuration excludes.
	 * @param context The context of the document.
	 */
	private _getApplyingShapes(context: IDocumentContext): IriShapeSet {
		const applying = this._workspaceShapes.getApplyingShapes(context);

		return this.getShapes(applying?.shapesGraphs ?? [], applying?.excludedShapes);
	}

	/**
	 * Scopes the workspace graph to the graphs of the workspace and those of a document.
	 * @param context The context of the document.
	 */
	private _scopeWorkspaceGraph(context: IDocumentContext): void {
		this._workspaceGraph.scopeTo(this._workspaceShapes.getWorkspaceGraphs(), context.graphs);
	}

	/**
	 * Indicates whether value shapes apply to a document, so that values can be generated in it.
	 * @param context The context of the document.
	 */
	hasValueShapes(context: IDocumentContext): boolean {
		return this._getApplyingShapes(context).valueShapes.length > 0;
	}

	/**
	 * Generates the value a value result asks for: the value its template gives, or for a
	 * template with a counter, a UUID or a ULID a new one, whose counter takes the next number in
	 * the workspace graph.
	 * @param context The context of the document the result is about.
	 * @param result A `PendingValue` or `NonconformingValue` result of the last validation of the
	 * document.
	 * @returns The value; none when the template cannot make one yet.
	 */
	generateValue(context: IDocumentContext, result: IriValidationResult): Term | undefined {
		const shape = result.valueShape;
		const focusNode = result.focusNode;

		if (result.expectedValue || !shape || !focusNode || !shape.lexicalForm.isGenerative) {
			return result.expectedValue;
		}

		const run = this._createMintingRun(context);
		const generated = run ? shape.generate(focusNode, run.context, pattern => run.allocator.allocateValueNumber(shape.path, pattern)) : undefined;

		return generated?.kind === 'value' ? generated.value : undefined;
	}

	/**
	 * Generates the values of the properties the resources of a document have none of yet, in the
	 * order their templates read each other. Counters take numbers of their own for each resource.
	 * @param context The context of the document.
	 * @returns The values, by the IRI of their resource; resources without new values are left out.
	 */
	mintPendingValues(context: IDocumentContext): Map<string, PropertyValue[]> {
		const run = this._createMintingRun(context);
		const valuesBySubject = new Map<string, PropertyValue[]>();

		if (!run || run.shapes.valueShapes.length === 0) {
			return valuesBySubject;
		}

		const minter = new ResourceMinter(new IriShapeSet([], run.shapes.valueShapes));

		for (const subject of run.context.graph.getAllSubjects()) {
			if (subject.termType !== 'NamedNode') {
				continue;
			}

			const values = minter.mint(subject, run.context, run.allocator).values.flatMap(({ shape, result }) => result.kind === 'value' ? [{ predicate: shape.path, value: result.value }] : []);

			if (values.length > 0) {
				valuesBySubject.set(subject.value, values);
			}
		}

		return valuesBySubject;
	}

	/**
	 * Gives the values that follow a rename of a resource: those of the templates that read
	 * `{$this}`, for the values that conform now. Values written by hand, and values of templates
	 * with a counter, a UUID or a ULID, are kept.
	 * @param context The context of the document that describes the resource.
	 * @param iri The IRI of the resource.
	 * @param newIri The IRI it is renamed to.
	 * @returns The values that change.
	 */
	getRenamedValues(context: IDocumentContext, iri: string, newIri: string): PropertyValue[] {
		const run = this._createMintingRun(context);

		return run ? this._getRenamedValues(run, RdfDataFactory.namedNode(iri), newIri) : [];
	}

	/**
	 * Gives the values that follow a rename of a resource in a run, as {@link getRenamedValues}
	 * describes them.
	 * @param run The run.
	 * @param subject The resource.
	 * @param newIri The IRI it is renamed to.
	 * @returns The values that change.
	 */
	private _getRenamedValues(run: MintingRun, subject: NamedNode, newIri: string): PropertyValue[] {
		const renamedGraph = new MintingGraph(run.context.graph, subject);
		const renamedContext: IriShapeContext = { ...run.context, graph: renamedGraph };
		const values: PropertyValue[] = [];

		renamedGraph.rename(RdfDataFactory.namedNode(newIri));

		for (const match of run.shapes.createValueMatcher(run.classAncestry)(run.context.graph.getTypes(subject))) {
			const shape = match.kind === 'shape' ? match.shape : undefined;

			if (!shape?.readsThis || shape.lexicalForm.isGenerative) {
				continue;
			}

			const status = shape.validate(subject, run.context);
			const generated = status.kind === 'conforming' ? shape.generate(renamedGraph.name, renamedContext) : undefined;

			// A value that is the resource itself is a reference, which the rename updates.
			if (status.kind === 'conforming' && generated?.kind === 'value' && !generated.value.equals(status.value) && !status.value.equals(subject)) {
				values.push({ predicate: shape.path, value: generated.value });
			}
		}

		return values;
	}

	/**
	 * Indicates whether a result has a quick fix that writes the document: a nonconforming IRI
	 * whose expected IRI is in its namespace, or a value that is pending or does not conform and
	 * that its template can make.
	 * @param result A result of the last validation of a document.
	 */
	isFixable(result: IriValidationResult): boolean {
		switch (result.code) {
			case 'NonconformingIri':
				return result.focusNode !== undefined && result.expected !== undefined && Uri.getNamespaceIri(result.expected) === Uri.getNamespaceIri(result.focusNode.value);
			case 'PendingValue':
			case 'NonconformingValue':
				return result.expectedValue !== undefined || (result.valueShape?.lexicalForm.isGenerative ?? false);
			default:
				return false;
		}
	}

	/**
	 * Plans the fixes of the results of the last validation of a document that {@link isFixable}
	 * accepts, for one resource or all of them: the values that are pending or do not conform are
	 * generated anew, and a nonconforming IRI is renamed, in the order the templates read each
	 * other. A rename to an IRI that is taken is left out, and so are values that collide.
	 * @param context The context of the document.
	 * @param subject The IRI of the resource to fix; all resources of the document when not given.
	 * @returns The fixes, one per resource with something to write; counters take numbers of their
	 * own for each resource.
	 */
	planFixes(context: IDocumentContext, subject?: string): ResourceFix[] {
		const resultsBySubject = new Map<string, IriValidationResult[]>();

		for (const result of this.getValidationResults(context.uri.toString())) {
			const iri = result.focusNode?.value;

			if (iri !== undefined && (subject === undefined || iri === subject)) {
				resultsBySubject.set(iri, [...resultsBySubject.get(iri) ?? [], result]);
			}
		}

		const run = [...resultsBySubject.values()].some(results => results.some(result => this.isFixable(result))) ? this._createMintingRun(context) : undefined;

		if (!run) {
			return [];
		}

		return [...resultsBySubject].flatMap(([iri, results]) => this._planResourceFix(run, iri, results) ?? []);
	}

	/**
	 * Plans the fix of the results of one resource: mints it with the values that do not conform
	 * left out, with its IRI shape when its IRI is renamed, and else with its value shapes only, so
	 * that values that read `{$this}` read the IRI it keeps. A rename also updates the conforming
	 * values that read `{$this}`.
	 * @param run The run.
	 * @param iri The IRI of the resource.
	 * @param results The results about the resource.
	 * @returns The fix; none when there is nothing to write.
	 */
	private _planResourceFix(run: MintingRun, iri: string, results: readonly IriValidationResult[]): ResourceFix | undefined {
		const fixable = results.filter(result => this.isFixable(result));

		if (fixable.length === 0) {
			return undefined;
		}

		const subject = RdfDataFactory.namedNode(iri);
		const regenerated = new Set(fixable.flatMap(result => result.code === 'NonconformingValue' && result.valueShape ? [result.valueShape.path] : []));
		const collided = new Set(results.filter(result => result.code === 'ValueCollision').map(result => result.valueShape?.path));
		const graph = new ClearedValuesGraph(run.context.graph, subject, regenerated);
		const valueShapes = new IriShapeSet([], run.shapes.valueShapes);
		const renamed = fixable.some(result => result.code === 'NonconformingIri') ? this._mint(run, run.shapes, subject, graph) : undefined;
		const newIri = renamed?.iri?.kind === 'iri' && this._canRename(run, iri, renamed.iri.iri) ? renamed.iri.iri : undefined;
		const minted = renamed && newIri ? renamed : this._mint(run, valueShapes, subject, graph);
		const values: PropertyValue[] = minted.values.flatMap(({ shape, result }) => result.kind === 'value' && !collided.has(shape.path) ? [{ predicate: shape.path, value: result.value }] : []);

		if (newIri) {
			values.push(...this._getRenamedValues(run, subject, newIri).filter(renamed => !values.some(value => value.predicate === renamed.predicate)));
		}

		return newIri || values.length > 0 ? { subject: iri, newIri, values } : undefined;
	}

	/**
	 * Mints a resource in a run.
	 * @param run The run.
	 * @param shapes The shapes to mint with.
	 * @param subject The resource.
	 * @param graph The statements of the document, as the resource is minted from them.
	 */
	private _mint(run: MintingRun, shapes: IriShapeSet, subject: NamedNode, graph: ClearedValuesGraph): MintingResult {
		return new ResourceMinter(shapes).mint(subject, { ...run.context, graph }, run.allocator);
	}

	/**
	 * Indicates whether a resource can be renamed to an IRI: another one in its namespace that no
	 * resource of the document or the workspace graph has.
	 * @param run The run.
	 * @param iri The IRI of the resource.
	 * @param newIri The IRI to rename it to.
	 */
	private _canRename(run: MintingRun, iri: string, newIri: string): boolean {
		const term = RdfDataFactory.namedNode(newIri);

		return newIri !== iri
			&& Uri.getNamespaceIri(newIri) === Uri.getNamespaceIri(iri)
			&& !run.context.graph.hasSubject(term)
			&& !this._workspaceGraph.hasSubject(term);
	}

	/**
	 * Prepares a run that generates values for a document: the statements of the document the
	 * shapes read, from its kept validator when there is one, the class hierarchy and the counters
	 * of the workspace graph.
	 * @param context The context of the document.
	 * @returns The run; none when no shapes apply to the document.
	 */
	private _createMintingRun(context: IDocumentContext): MintingRun | undefined {
		const shapes = this._getApplyingShapes(context);

		if (shapes.isEmpty) {
			return undefined;
		}

		this._scopeWorkspaceGraph(context);

		const validation = this._validations.get(context.uri.toString());
		const validator = validation?.shapes === shapes ? validation.validator : this._createValidator(context, shapes, this._readStatements(context.graphs, shapes.predicates));
		const workspaceGraph = this._workspaceGraph;
		const classAncestry = new ClassAncestry(classIri => workspaceGraph.getObjects(RdfDataFactory.namedNode(classIri), RDFS.subClassOf)
			.filter(superClass => superClass.termType === 'NamedNode')
			.map(superClass => superClass.value));

		return { shapes, context: { ...validator.context, classAncestry }, classAncestry, allocator: new CounterAllocator([workspaceGraph]) };
	}

	/**
	 * Gives the results of the last validation of a document.
	 * @param documentUri The document URI.
	 */
	getValidationResults(documentUri: string): readonly IriValidationResult[] {
		return this._results.get(documentUri) ?? [];
	}

	/**
	 * Gives the named shape a result comes from and the shapes graph that states it: the first
	 * named node shape that holds its IRI shape, else the IRI shape when it is named.
	 * @param result A result of the last validation of a document.
	 * @returns The shape; none when the result has no shape, or only blank nodes name it.
	 */
	getResultShape(result: IriValidationResult): ResultShape | undefined {
		const sourceShape = result.sourceShape;
		const report = sourceShape ? [...this._shapeGraphReports.values()].find(r => r.shapes.shapes.includes(sourceShape)) : undefined;

		if (!sourceShape || !report) {
			return undefined;
		}

		const nodeShape = sourceShape.nodeShapes.find(term => this._isNamedInIriLink(report.graphUri, term, 'subject'));
		const shape = nodeShape ?? (this._isNamedInIriLink(report.graphUri, sourceShape.id, 'object') ? sourceShape.id : undefined);

		return shape ? { shape, shapesGraph: report.graphUri } : undefined;
	}

	/**
	 * Gives where a result is shown in its document: a result about a value on the objects of its
	 * property, in the first statement about the resource that states it; any other result, and one
	 * about a property without a value, on the first statement about the resource.
	 * @param context The context of the document.
	 * @param result A result of the last validation of the document.
	 * @returns The range; none for a result about the document, or a resource it does not describe.
	 */
	getResultRange(context: IDocumentContext, result: IriValidationResult): Range | undefined {
		const focusNode = result.focusNode?.value;
		const path = result.valueShape?.path;
		const subjectRanges = focusNode ? context.subjects.getRanges(focusNode) : [];

		if (path && context.isTokenized()) {
			const tokens = context.tokens;

			for (const subjectRange of subjectRanges) {
				const subjectIndex = getTokenIndexAtPosition(tokens, subjectRange.start);
				const objects = subjectIndex >= 0 ? getObjectLists(tokens, context.namespaces, subjectIndex).find(list => list.predicate === path) : undefined;

				if (objects) {
					return { start: getTokenRange(tokens[objects.startIndex]).start, end: getTokenRange(tokens[objects.endIndex]).end };
				}
			}
		}

		return subjectRanges[0];
	}

	/**
	 * Whether a named node is the subject or the object of a `mint:iri` statement of a graph, which
	 * tells a named shape from a blank node with the same label.
	 * @param graphUri The shapes graph URI.
	 * @param iri The IRI.
	 * @param position Where the IRI stands in the statement.
	 */
	private _isNamedInIriLink(graphUri: string, iri: string, position: 'subject' | 'object'): boolean {
		const term = this._store.dataFactory.namedNode(iri);
		const predicate = this._store.dataFactory.namedNode(MINT.iri);

		return position === 'subject'
			? this._store.any(graphUri, term, predicate, null, false)
			: this._store.any(graphUri, null, predicate, term, false);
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
	 * Gives the IRI shapes of shapes graphs.
	 * @param shapeGraphUris The shapes graph URIs.
	 * @param excludedShapes The IRIs of the node shapes, property shapes and IRI shapes to leave out.
	 * @returns The shapes of all graphs together.
	 */
	getShapes(shapeGraphUris: readonly string[], excludedShapes: ReadonlySet<string> = new Set()): IriShapeSet {
		if (shapeGraphUris.length === 0) {
			return new IriShapeSet([]);
		}

		const parts = shapeGraphUris.map(uri => this._readShapeGraph(uri, excludedShapes).shapes);

		if (parts.length === 1) {
			return parts[0];
		}

		const key = `${shapeGraphUris.join('\n')}\n${getExclusionKey(excludedShapes)}`;
		const merged = this._mergedShapes.get(key);

		if (merged && merged.parts.length === parts.length && merged.parts.every((part, index) => part === parts[index])) {
			return merged.shapes;
		}

		const shapes = new IriShapeSet(parts.flatMap(part => part.shapes));

		this._mergedShapes.set(key, { parts, shapes });

		return shapes;
	}

	/**
	 * Gives the problems in the IRI shapes of a document that is a shapes graph.
	 * @param context The context of the document.
	 * @returns The problems; none when the document holds no shapes.
	 */
	async getShapeProblems(context: IDocumentContext): Promise<readonly IriShapeProblem[]> {
		const shapesGraphs = new Set(this._workspaceShapes.getShapesGraphs());

		return context.graphs
			.filter(graph => shapesGraphs.has(graph))
			.flatMap(graph => this._readShapeGraph(graph, new Set()).problems);
	}

	/**
	 * Reads the IRI shapes of a shapes graph, or gives those read before for the same version and
	 * excluded shapes.
	 * @param graphUri The shapes graph URI.
	 * @param excludedShapes The IRIs of the shapes to leave out.
	 */
	private _readShapeGraph(graphUri: string, excludedShapes: ReadonlySet<string>): ShapeGraphReport {
		const version = this._store.getGraphVersion(graphUri);
		const prefixes = this._getShapeGraphPrefixes(graphUri);
		const exclusionKey = getExclusionKey(excludedShapes);
		const signature = `${version}\n${JSON.stringify(prefixes)}`;
		const key = `${graphUri}\n${exclusionKey}`;
		const cached = this._shapeGraphReports.get(key);

		if (cached?.signature === signature) {
			return cached;
		}

		const statements = this._store.matchAll(graphUri, null, null, null, false);
		const { shapes, problems } = IriShapeReader.read(excludedShapes.size > 0 ? withoutExcludedShapes(statements, excludedShapes) : statements, prefixes);
		const report = { graphUri, signature, shapes, problems };

		this._shapeGraphReports.set(key, report);

		return report;
	}

	/**
	 * Gives the prefixes declared where a shapes graph is written, which the paths in its templates
	 * use: those of its document context.
	 * @param graphUri The shapes graph URI.
	 */
	private _getShapeGraphPrefixes(graphUri: string): PrefixMap {
		const context = Object.values(this._contextService.contexts).find(c => c.graphs.includes(graphUri));

		return context?.namespaces ?? {};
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

	dispose(): void {
		for (const disposable of this._disposables) {
			disposable.dispose();
		}

		this._shapeGraphReports.clear();
		this._results.clear();
		this._validations.clear();
		this._mergedShapes.clear();
	}
}

/**
 * Gives the key of a set of excluded shapes, the same for the same shapes in any order.
 * @param excludedShapes The IRIs of the excluded shapes.
 */
function getExclusionKey(excludedShapes: ReadonlySet<string>): string {
	return [...excludedShapes].sort().join(' ');
}

/**
 * Leaves out the `mint:iri` statements of excluded shapes: those of an excluded node shape or
 * property shape, and those that name an excluded IRI shape. An IRI shape that is a blank node is
 * excluded through the shape that holds it.
 * @param statements The statements of a shapes graph.
 * @param excludedShapes The IRIs of the excluded shapes.
 */
function* withoutExcludedShapes(statements: Iterable<Quad>, excludedShapes: ReadonlySet<string>): Generator<Quad> {
	for (const quad of statements) {
		const isExcluded = quad.predicate.value === MINT.iri && (excludedShapes.has(quad.subject.value) || excludedShapes.has(quad.object.value));

		if (!isExcluded) {
			yield quad;
		}
	}
}

/**
 * Leaves out the results that a result suppression names, and gives the others the severity of the
 * last severity override of their shape. IRI results are keyed by their code in place of a
 * constraint component and have no path.
 * @param results The results of a validation.
 * @param suppressions The suppressions that concern the document.
 */
function applySuppressions(results: readonly IriValidationResult[], suppressions: readonly ValidationSuppression[]): readonly IriValidationResult[] {
	if (suppressions.length === 0) {
		return results;
	}

	const output: IriValidationResult[] = [];

	for (const result of results) {
		let severity: string | undefined;
		let isSuppressed = false;

		for (const suppression of suppressions) {
			if (!isFromShape(result.sourceShape, suppression.shape)) {
				continue;
			}

			if (suppression.kind === 'severity') {
				severity = SH[suppression.severity];
			} else if (suppression.focusNode === result.focusNode?.value && suppression.constraint === result.code && suppression.path === undefined) {
				isSuppressed = true;
			}
		}

		if (!isSuppressed) {
			output.push(severity ? { ...result, severity } : result);
		}
	}

	return output;
}

/**
 * Whether a result comes from a shape: its IRI shape, or a node shape that holds it. An IRI shape
 * that is a blank node is named through its node shape.
 * @param shape The IRI shape of the result.
 * @param shapeIri The IRI of the shape.
 */
function isFromShape(shape: IriShape | undefined, shapeIri: string): boolean {
	return shape !== undefined && (shape.id === shapeIri || shape.nodeShapes.includes(shapeIri));
}
