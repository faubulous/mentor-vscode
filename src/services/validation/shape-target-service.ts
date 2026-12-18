import * as vscode from 'vscode';
import type { Quad_Object, Quad_Subject, Term } from '@rdfjs/types';
import { RDF, SH, Store } from '@faubulous/mentor-rdf';
import { IWorkspaceFileService, IWorkspaceIndexerService } from '@src/services/core';
import { IDocumentContextService } from '@src/services/document';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { RdfDataFactory } from '@src/utilities/rdf';
import { AUTHORING_PROFILES_SETTING, getAllReferencedShapeUris } from './shacl-validation-configuration';
import { ShaclValidationService } from './shacl-validation-service';
import { ShapeGraphService } from './shape-graph-service';
import { DocumentShape } from './document-shape';
import { ShapeTarget } from './shape-target';
import { ShapeTargetFile } from './shape-target-file';

/**
 * The predicates that give a shape targets of its own.
 */
const TARGET_PREDICATES = [
	SH.targetClass,
	SH.targetNode,
	SH.targetSubjectsOf,
	SH.targetObjectsOf,
	SH.target,
];

/**
 * Finds the focus nodes the shapes of a shape graph validate in the documents of the
 * authoring profiles that include the shape graph, as a validation run resolves them.
 */
export class ShapeTargetService implements vscode.Disposable {
	private readonly _disposables: vscode.Disposable[] = [];

	/**
	 * The target files per shape, keyed by shape graph and shape. Cleared whenever a
	 * document, a shape graph or the profiles change.
	 */
	private readonly _targetFilesByShape = new Map<string, Promise<ShapeTargetFile[]>>();

	private readonly _onDidChangeTargets = new vscode.EventEmitter<void>();

	/**
	 * Fires when the targets of shapes may have changed.
	 */
	readonly onDidChangeTargets: vscode.Event<void> = this._onDidChangeTargets.event;

	constructor(
		private readonly _store: Store,
		private readonly _contextService: IDocumentContextService,
		private readonly _workspaceIndexerService: IWorkspaceIndexerService,
		private readonly _workspaceFileService: IWorkspaceFileService,
		private readonly _validationService: ShaclValidationService,
		shapeGraphService: ShapeGraphService
	) {
		this._disposables.push(
			this._onDidChangeTargets,
			_contextService.onDidChangeDocumentContext(() => this._invalidate()),
			shapeGraphService.onDidChangeShapeGraphs(() => this._invalidate()),
			vscode.workspace.onDidChangeConfiguration(e => {
				if (e.affectsConfiguration(AUTHORING_PROFILES_SETTING) || e.affectsConfiguration('mentor.shacl.maxGraphSize')) {
					this._invalidate();
				}
			})
		);
	}

	/**
	 * Stops listening for changes.
	 */
	dispose(): void {
		for (const disposable of this._disposables) {
			disposable.dispose();
		}
	}

	/**
	 * Gets the shape graphs of a document that an authoring profile includes.
	 * @param context The document.
	 * @returns The graph URIs of the document that are shape graphs of a profile.
	 */
	getProfileShapeGraphs(context: IDocumentContext): string[] {
		const shapeGraphUris = new Set(getAllReferencedShapeUris(this._validationService.getValidationSettings()));

		return context.graphs.filter(graphUri => shapeGraphUris.has(graphUri));
	}

	/**
	 * Gets the node shapes and property shapes described in a document.
	 * @param context The document.
	 * @returns The shapes, in the order of their first subject position.
	 */
	getShapes(context: IDocumentContext): DocumentShape[] {
		const shapes: DocumentShape[] = [];

		for (const subject of context.subjects.keys()) {
			const term = this._getSubjectTerm(context.graphs, subject);

			if (!term) {
				continue;
			}

			const isPropertyShape = this._isPropertyShape(context.graphs, term);

			if (isPropertyShape || this._isNodeShape(context.graphs, term)) {
				shapes.push({
					term,
					isPropertyShape,
					label: this._getShapeLabel(context, term),
					ranges: context.subjects.getRanges(subject),
				});
			}
		}

		return shapes;
	}

	/**
	 * Gets the focus nodes a shape validates, per document of the profiles that include
	 * its shape graph. Waits for the workspace index, so that no document is missed.
	 * @param shapeGraphUri The shape graph of the shape.
	 * @param shape The shape.
	 * @returns The documents with at least one focus node, in workspace file order.
	 */
	getTargetFiles(shapeGraphUri: string, shape: Term): Promise<ShapeTargetFile[]> {
		const key = `${shapeGraphUri}\n${shape.termType}:${shape.value}`;
		let targetFiles = this._targetFilesByShape.get(key);

		if (!targetFiles) {
			targetFiles = this._resolveTargetFiles(shapeGraphUri, shape);

			this._targetFilesByShape.set(key, targetFiles);
		}

		return targetFiles;
	}

	/**
	 * Drops the cached targets and announces that they may have changed.
	 */
	private _invalidate(): void {
		this._targetFilesByShape.clear();
		this._onDidChangeTargets.fire();
	}

	/**
	 * Resolves the focus nodes of a shape in every profile document that is validated
	 * against its shape graph.
	 * @param shapeGraphUri The shape graph of the shape.
	 * @param shape The shape.
	 * @returns The documents with at least one focus node.
	 */
	private async _resolveTargetFiles(shapeGraphUri: string, shape: Term): Promise<ShapeTargetFile[]> {
		await this._workspaceIndexerService.waitForIndexed();

		const targetFiles: ShapeTargetFile[] = [];

		for (const uri of this._workspaceFileService.files) {
			const context = this._contextService.contexts[uri.toString()];

			if (!context || !this._validationService.getEffectiveShapeGraphs(uri).includes(shapeGraphUri)) {
				continue;
			}

			const focusNodes = await this._validationService.resolveFocusNodes(context, shape);

			if (focusNodes.length === 0) {
				continue;
			}

			targetFiles.push({
				uri,
				targets: this._getTargets(context, focusNodes),
				exceedsMaxGraphSize: this._validationService.exceedsMaxGraphSize(context),
			});
		}

		return targetFiles;
	}

	/**
	 * Places focus nodes in a document and sorts them in document order.
	 * @param context The document.
	 * @param focusNodes The focus nodes.
	 * @returns The targets.
	 */
	private _getTargets(context: IDocumentContext, focusNodes: Term[]): ShapeTarget[] {
		const targets = focusNodes.map(term => ({
			term,
			label: this._getLabel(context, term),
			location: new vscode.Location(context.uri, this._getRange(context, term)),
		}));

		return targets.sort((a, b) => a.location.range.start.compareTo(b.location.range.start));
	}

	/**
	 * Gets where a focus node is described in a document.
	 * @param context The document.
	 * @param term The focus node.
	 * @returns Its first subject position, else its first reference, else the start of the document.
	 */
	private _getRange(context: IDocumentContext, term: Term): vscode.Range {
		const range = context.subjects.first(term.value) ?? context.references.first(term.value);

		if (!range) {
			return new vscode.Range(0, 0, 0, 0);
		}

		return new vscode.Range(range.start.line, range.start.character, range.end.line, range.end.character);
	}

	/**
	 * Gets the label of a focus node.
	 * @param context The document.
	 * @param term The focus node.
	 * @returns The resource label of a named node, a quoted literal, or a blank node marker.
	 */
	private _getLabel(context: IDocumentContext, term: Term): string {
		switch (term.termType) {
			case 'NamedNode': {
				return context.getResourceLabel(term.value).value;
			}
			case 'Literal': {
				return `"${term.value}"`;
			}
			default: {
				return '[ ]';
			}
		}
	}

	/**
	 * Gets the label of a shape.
	 * @param context The shape document.
	 * @param term The shape.
	 * @returns The resource label of a named shape; for an anonymous shape its path, as in `[ sh:path name ]`.
	 */
	private _getShapeLabel(context: IDocumentContext, term: Quad_Subject): string {
		if (term.termType === 'NamedNode') {
			return context.getResourceLabel(term.value).value;
		}

		const path = this._store.matchAll(context.graphs, term, RdfDataFactory.namedNode(SH.path), null, false).next().value?.object;

		return path?.termType === 'NamedNode' ? `[ sh:path ${context.getResourceLabel(path.value).value} ]` : '[ ]';
	}

	/**
	 * Gets the term of a subject of a document: the named node or the blank node the
	 * subject index key stands for.
	 * @param graphUris The graphs of the document.
	 * @param subject The subject index key: an IRI or a blank node identifier.
	 * @returns The term, or `undefined` if no statement of the document has it as subject.
	 */
	private _getSubjectTerm(graphUris: string[], subject: string): Quad_Subject | undefined {
		for (const term of [RdfDataFactory.namedNode(subject), RdfDataFactory.blankNode(subject)]) {
			if (this._hasStatement(graphUris, term, null, null)) {
				return term;
			}
		}

		return undefined;
	}

	/**
	 * Whether a subject is a property shape: typed `sh:PropertyShape`, with an `sh:path`
	 * or the value of an `sh:property`.
	 */
	private _isPropertyShape(graphUris: string[], term: Quad_Subject): boolean {
		return this._hasStatement(graphUris, term, RDF.type, SH.PropertyShape)
			|| this._hasStatement(graphUris, term, SH.path, null)
			|| this._hasStatement(graphUris, null, SH.property, term);
	}

	/**
	 * Whether a subject is a node shape: typed `sh:NodeShape` or with targets of its own.
	 */
	private _isNodeShape(graphUris: string[], term: Quad_Subject): boolean {
		return this._hasStatement(graphUris, term, RDF.type, SH.NodeShape)
			|| TARGET_PREDICATES.some(predicate => this._hasStatement(graphUris, term, predicate, null));
	}

	/**
	 * Whether the graphs hold a statement matching the pattern.
	 * @param graphUris The graphs.
	 * @param subject The subject, or `null` for any.
	 * @param predicate The predicate IRI, or `null` for any.
	 * @param object The object as a term or an IRI, or `null` for any.
	 */
	private _hasStatement(graphUris: string[], subject: Quad_Subject | null, predicate: string | null, object: Quad_Object | string | null): boolean {
		const predicateTerm = predicate === null ? null : RdfDataFactory.namedNode(predicate);
		const objectTerm = typeof object === 'string' ? RdfDataFactory.namedNode(object) : object;
		const matches = this._store.matchAll(graphUris, subject, predicateTerm, objectTerm, false);

		return !matches.next().done;
	}
}
