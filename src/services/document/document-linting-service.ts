import * as vscode from 'vscode';
import { IriShapeProblem, IriValidationResult, VocabularyRepository } from '@faubulous/mentor-rdf';
import { IToken } from '@faubulous/mentor-rdf-parsers';
import { IWorkspaceIndexerService } from '@src/services/core';
import { IDocumentContextService } from '@src/services/document';
import { IDocumentFactory } from '@src/services/document/document-factory.interface';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { getIriFromToken, getIriFromIriReference, getTokenPosition } from '@src/utilities';
import { WorkspaceUri } from '@src/providers/workspace-uri';
import { getConfig } from '@src/utilities/vscode/config';
import { Debouncer } from '@src/utilities/debounce';
import { createEventLoopYielder } from '@src/utilities/scheduling';
import { IriShapeService } from '@src/services/validation/iri-shape-service';
import { ShaclDiagnosticsMapper } from '@src/services/validation/shacl-diagnostics-mapper';

/**
 * The delay after indexing finished or the shapes changed before the IRIs of the files that are
 * not open are checked.
 */
const WORKSPACE_IRI_CHECK_DELAY_MS = 500;

/**
 * Provides additional diagnostics for RDF documents that require access
 * to the mentor in-memory triple store.
 *
 * This service supplements the LSP-based diagnostics from the language
 * servers with diagnostics that require knowledge of the workspace RDF data,
 * such as validating that referenced IRIs exist in the triple store.
 *
 * Open documents get all of its diagnostics. With `index.diagnoseFiles`, the IRIs of the indexed
 * workspace files that are not open are checked too, in the background after indexing and when
 * the shapes change, so that the Problems view gives an overview of the workspace.
 */
export class DocumentLintingService implements vscode.Disposable {
	/**
	 * The diagnostic collection for document linting.
	 */
	private readonly _diagnosticCollection: vscode.DiagnosticCollection;

	/**
	 * Disposables for event subscriptions.
	 */
	private readonly _disposables: vscode.Disposable[] = [];

	/**
	 * Cached linting enabled state (kill switch).
	 */
	private _lintingEnabled: boolean = false;

	/**
	 * The state each open document was last linted in: its version and the version of the
	 * store, which changes with every graph of the workspace. Unresolved references depend
	 * on the other documents, so the whole store is part of the state.
	 */
	private readonly _lintedStates = new Map<string, string>();

	/**
	 * The URIs of the files that are not open whose IRI diagnostics the workspace check published.
	 */
	private readonly _unopenedUris = new Set<string>();

	/**
	 * Delays the workspace check until indexing and shape changes settle.
	 */
	private readonly _workspaceCheckDebouncer = new Debouncer(WORKSPACE_IRI_CHECK_DELAY_MS);

	/**
	 * Cancels the workspace check in progress when another one starts.
	 */
	private _workspaceCheck: vscode.CancellationTokenSource | undefined;

	constructor(
		context: vscode.ExtensionContext,
		private readonly _vocabulary: VocabularyRepository,
		private readonly _documentFactory: IDocumentFactory,
		private readonly _workspaceIndexerService: IWorkspaceIndexerService,
		private readonly _contextService: IDocumentContextService,
		private readonly _iriShapes?: IriShapeService
	) {
		this._diagnosticCollection = vscode.languages.createDiagnosticCollection('mentor-linting');

		this._loadLintingEnabledState();

		// Self-register with the extension context for automatic disposal
		context.subscriptions.push(this);

		// Wait for workspace indexing to complete before starting validation
		this._workspaceIndexerService.waitForIndexed().then(() => {
			// Subscribe to change events
			this._subscribeChangeEvents();

			// Validate all currently open documents and notebooks
			this._validateAllOpenDocuments();
			this._validateAllOpenNotebooks();
			this._scheduleWorkspaceIriCheck();
		});
	}

	/**
	 * Refresh the cached linting enabled state.
	 */
	private _loadLintingEnabledState(): void {
		this._lintingEnabled = !!getConfig().get<boolean>('linting.enabled', false);
	}

	/**
	 * Dispose the provider and clean up resources.
	 */
	dispose(): void {
		this._workspaceCheckDebouncer.dispose();
		this._workspaceCheck?.cancel();
		this._workspaceCheck?.dispose();
		this._diagnosticCollection.dispose();

		for (const disposable of this._disposables) {
			disposable.dispose();
		}
	}

	/**
	 * Check if the document is a supported RDF language.
	 */
	private _isSupportedLanguage(languageId: string): boolean {
		return this._documentFactory.supportedLanguages.has(languageId);
	}

	private _subscribeChangeEvents() {
		// Validate after the context service has fully rebuilt tokens and triples.
		// This fires only for the active document, which is the correct point to
		// read fresh context — text-change events fire before the language server
		// delivers updated tokens, so validating there reads stale data.
		this._disposables.push(this._contextService.onDidChangeDocumentContext((context) => {
			if (!context) {
				return;
			}

			const document = vscode.workspace.textDocuments.find(d => d.uri.toString() === context.uri.toString());

			if (document && this._isSupportedLanguage(document.languageId)) {
				// The event also fires when an unchanged document becomes active again, e.g. on
				// a switch between tabs; its diagnostics are still valid then.
				if (this._lintedStates.get(document.uri.toString()) === this._getLintState(document)) {
					return;
				}

				this._validateDocument(document);
			}
		}));

		// Subscribe to text document events
		this._disposables.push(vscode.workspace.onDidOpenTextDocument((doc) => this._onDocumentOpened(doc)));
		this._disposables.push(vscode.workspace.onDidCloseTextDocument((doc) => this._onDocumentClosed(doc)));

		// Subscribe to notebook document events
		this._disposables.push(vscode.workspace.onDidOpenNotebookDocument((notebook) => this._onNotebookOpened(notebook)));
		this._disposables.push(vscode.workspace.onDidCloseNotebookDocument((notebook) => this._onNotebookClosed(notebook)));
		this._disposables.push(vscode.workspace.onDidChangeNotebookDocument((e) => this._onNotebookChanged(e)));

		// The IRIs of all open documents are checked again when the repository configuration or the
		// shapes graphs change.
		if (this._iriShapes) {
			this._disposables.push(this._iriShapes.onDidChangeShapes(() => {
				this._lintedStates.clear();

				this._validateAllOpenDocuments();
				this._validateAllOpenNotebooks();
				this._scheduleWorkspaceIriCheck();
			}));

			this._disposables.push(this._workspaceIndexerService.onDidFinishIndexing(() => this._scheduleWorkspaceIriCheck()));
		}

		// Subscribe to configuration change events
		this._disposables.push(vscode.workspace.onDidChangeConfiguration((e) => {
			if (e.affectsConfiguration('mentor.linting.unresolvedReferenceSeverity') ||
				e.affectsConfiguration('mentor.linting.unresolvedWorkspaceGraphSeverity')) {
				this._lintedStates.clear();
				this._diagnosticCollection.clear();

				this._validateAllOpenDocuments();
				this._validateAllOpenNotebooks();
			}

			if (e.affectsConfiguration('mentor.index.diagnoseFiles')) {
				this._scheduleWorkspaceIriCheck();
			}

			if (e.affectsConfiguration('mentor.linting.enabled')) {
				this._loadLintingEnabledState();
				this._lintedStates.clear();

				this._diagnosticCollection.clear();

				this._validateAllOpenDocuments();
				this._validateAllOpenNotebooks();
			}
		}));
	}

	/**
	 * Handle document open events.
	 */
	private _onDocumentOpened(document: vscode.TextDocument): void {
		if (this._isSupportedLanguage(document.languageId)) {
			this._validateDocument(document);
		}
	}

	/**
	 * Handle document close events.
	 */
	private _onDocumentClosed(document: vscode.TextDocument): void {
		if (this._isSupportedLanguage(document.languageId)) {
			this._diagnosticCollection.delete(document.uri);
		}

		// The diagnostics are gone, so a reopened document must be linted again.
		this._lintedStates.delete(document.uri.toString());
		this._iriShapes?.clearValidationResults(document.uri.toString());

		// A closed workspace file keeps the diagnostics of the workspace check.
		const context = this._contextService.getDocumentContextFromUri(document.uri.toString());

		if (context && this._isWorkspaceCheckEnabled() && this._isUnopenedWorkspaceFile(context)) {
			void this._checkUnopenedDocument(context);
		}
	}

	/**
	 * Handle notebook open events.
	 */
	private _onNotebookOpened(notebook: vscode.NotebookDocument): void {
		this._validateNotebook(notebook);
	}

	/**
	 * Handle notebook close events.
	 */
	private _onNotebookClosed(notebook: vscode.NotebookDocument): void {
		// Clear diagnostics for all cells in the notebook
		for (const cell of notebook.getCells()) {
			if (this._isSupportedLanguage(cell.document.languageId)) {
				this._diagnosticCollection.delete(cell.document.uri);
			}
		}
	}

	/**
	 * Handle notebook change events.
	 */
	private _onNotebookChanged(e: vscode.NotebookDocumentChangeEvent): void {
		// Cell content changes are handled by onDidChangeDocumentContext once the
		// language server delivers fresh tokens. Only handle structural changes here.
		for (const contentChange of e.contentChanges) {
			// Clear diagnostics for removed cells.
			for (const cell of contentChange.removedCells) {
				if (this._isSupportedLanguage(cell.document.languageId)) {
					this._diagnosticCollection.delete(cell.document.uri);
				}
			}
		}
	}

	/**
	 * Validate all currently open RDF documents.
	 */
	private _validateAllOpenDocuments(): void {
		for (const document of vscode.workspace.textDocuments) {
			if (this._isSupportedLanguage(document.languageId)) {
				this._validateDocument(document);
			}
		}
	}

	/**
	 * Validate all currently open notebooks.
	 */
	private _validateAllOpenNotebooks(): void {
		for (const notebook of vscode.workspace.notebookDocuments) {
			this._validateNotebook(notebook);
		}
	}

	/**
	 * Validate all supported cells in a notebook.
	 */
	private _validateNotebook(notebook: vscode.NotebookDocument): void {
		for (const cell of notebook.getCells()) {
			if (this._isSupportedLanguage(cell.document.languageId)) {
				this._validateDocument(cell.document);
			}
		}
	}

	/**
	 * Validate a document and update diagnostics.
	 * @param document The document to validate.
	 */
	private async _validateDocument(document: vscode.TextDocument): Promise<void> {
		const context = this._contextService.getDocumentContextFromUri(document.uri.toString());

		if (!context) {
			return;
		}

		this._lintedStates.set(document.uri.toString(), this._getLintState(document));

		const diagnostics: vscode.Diagnostic[] = [
			...await this._getInvalidWorkspaceGraphDiagnostics(document, context),
			...(this._lintingEnabled ? await this._getUndefinedIriDiagnostics(document, context) : []),
			...await this._getIriShapeDiagnostics(context),
		];

		this._diagnosticCollection.set(document.uri, diagnostics);
		this._unopenedUris.delete(document.uri.toString());
	}

	/**
	 * Whether the IRIs of the files that are not open are checked: with the IRI check and
	 * `index.diagnoseFiles`.
	 */
	private _isWorkspaceCheckEnabled(): boolean {
		return this._iriShapes !== undefined && getConfig().get<boolean>('index.diagnoseFiles', true) !== false;
	}

	/**
	 * Checks the IRIs of the files that are not open once indexing and shape changes settled.
	 */
	private _scheduleWorkspaceIriCheck(): void {
		this._workspaceCheckDebouncer.schedule(() => void this._checkUnopenedDocuments());
	}

	/**
	 * Checks the IRIs of the indexed workspace files that are not open and publishes the results,
	 * yielding to the event loop between files. A new check cancels the one in progress. Without
	 * the workspace check, its diagnostics are removed.
	 */
	private async _checkUnopenedDocuments(): Promise<void> {
		this._workspaceCheck?.cancel();
		this._workspaceCheck?.dispose();

		const cancellation = new vscode.CancellationTokenSource();

		this._workspaceCheck = cancellation;

		if (!this._isWorkspaceCheckEnabled()) {
			this._deleteUnopenedDiagnostics(new Set());

			return;
		}

		const eventLoop = createEventLoopYielder();
		const checked = new Set<string>();

		for (const context of Object.values(this._contextService.contexts)) {
			await eventLoop.yieldIfBusy();

			if (cancellation.token.isCancellationRequested) {
				return;
			}

			if (this._isUnopenedWorkspaceFile(context)) {
				await this._checkUnopenedDocument(context);

				checked.add(context.uri.toString());
			}
		}

		this._deleteUnopenedDiagnostics(checked);
	}

	/**
	 * Checks the IRIs of a workspace file that is not open and publishes the results.
	 * @param context The context of the file.
	 */
	private async _checkUnopenedDocument(context: IDocumentContext): Promise<void> {
		if (!this._iriShapes) {
			return;
		}

		const [results, problems] = await Promise.all([
			this._iriShapes.validateUnopenedDocument(context),
			this._iriShapes.getShapeProblems(context),
		]);

		const key = context.uri.toString();
		const diagnostics = this._toIriShapeDiagnostics(context, results, problems);

		if (diagnostics.length > 0) {
			this._diagnosticCollection.set(context.uri, diagnostics);
			this._unopenedUris.add(key);
		} else if (this._unopenedUris.delete(key)) {
			this._diagnosticCollection.delete(context.uri);
		}
	}

	/**
	 * Removes the diagnostics the workspace check published for files it no longer checks.
	 * @param kept The URIs of the files whose diagnostics stay.
	 */
	private _deleteUnopenedDiagnostics(kept: ReadonlySet<string>): void {
		for (const uri of [...this._unopenedUris]) {
			if (!kept.has(uri)) {
				this._unopenedUris.delete(uri);
				this._diagnosticCollection.delete(vscode.Uri.parse(uri));
			}
		}
	}

	/**
	 * Whether a document is a workspace file that is not open in an editor: the workspace check
	 * covers those, and leaves notebook cells and documents outside the workspace to their editors.
	 * @param context The context of the document.
	 */
	private _isUnopenedWorkspaceFile(context: IDocumentContext): boolean {
		const uri = context.uri.toString();

		return context.uri.scheme !== 'vscode-notebook-cell' &&
			context.graphIri.scheme === WorkspaceUri.uriScheme &&
			!vscode.workspace.textDocuments.some(document => document.uri.toString() === uri);
	}

	/**
	 * Describes the state a document is linted in, see {@link _lintedStates}.
	 * @param document The document.
	 */
	private _getLintState(document: vscode.TextDocument): string {
		return `${document.version}:${this._vocabulary.store.version}`;
	}

	/**
	 * Get diagnostics for workspace: URI references that do not resolve to a known graph in the store.
	 * Only works for token-based documents (Turtle, TriG, SPARQL).
	 */
	private async _getInvalidWorkspaceGraphDiagnostics(document: vscode.TextDocument, context: IDocumentContext): Promise<vscode.Diagnostic[]> {
		if (!(context instanceof TurtleDocument)) {
			return [];
		}

		const severity = this._getSeverityLevel('linting.unresolvedWorkspaceGraphSeverity', 'Warning');

		if (severity === null) {
			return [];
		}

		const diagnostics: vscode.Diagnostic[] = [];
		const cache = new Map<string, boolean>();

		for (let i = 1; i < context.tokens.length; i++) {
			const previousToken = context.tokens[i - 1];

			if (previousToken.tokenType?.name === 'PNAME_NS') {
				continue;
			}

			const currentToken = context.tokens[i];

			if (currentToken.tokenType?.name !== 'IRIREF') {
				continue;
			}

			const iri = getIriFromIriReference(currentToken.image);

			if (!iri.startsWith('workspace:')) {
				continue;
			}

			// Skip deprecated workspace:/path URIs — already reported by DeprecatedWorkspaceUriLinter.
			if (/^workspace:\/(?!\/)/.test(iri)) {
				continue;
			}

			const canonicalUri = WorkspaceUri.toCanonicalString(iri);

			let exists = cache.get(canonicalUri);

			if (exists === undefined) {
				exists = this._vocabulary.store.hasGraph(canonicalUri);

				cache.set(canonicalUri, exists);
			}

			if (!exists) {
				const diagnostic = this._createDiagnosticForToken(
					currentToken,
					`Workspace graph not found: '${canonicalUri}'.`,
					severity,
					'UnresolvedWorkspaceGraph'
				);

				diagnostics.push(diagnostic);
			}
		}

		return diagnostics;
	}

	/**
	 * Get diagnostics for undefined IRI references.
	 * Only works for token-based documents (Turtle, TriG, SPARQL).
	 */
	private async _getUndefinedIriDiagnostics(document: vscode.TextDocument, context: IDocumentContext): Promise<vscode.Diagnostic[]> {
		// Only token-based documents support IRI validation
		if (!(context instanceof TurtleDocument)) {
			return [];
		}

		const severity = this._getSeverityLevel('linting.unresolvedReferenceSeverity', 'Warning');

		if (severity === null) {
			return [];
		}

		const diagnostics: vscode.Diagnostic[] = [];
		const graphs = this._getGraphsExcept(context.graphs);

		// Cache the resolution status of IRIs for quick lookup of recurring references.
		const cache = new Map<string, boolean>();

		for (let i = 1; i < context.tokens.length; i++) {
			const previousToken = context.tokens[i - 1];

			if (previousToken.tokenType?.name === 'PNAME_NS') {
				// Do not check IRI references for prefix definitions. Wrong prefixes
				// will be detected by non-resolvable IRIs in the document.
				continue;
			}

			const currentToken = context.tokens[i];

			if (currentToken.tokenType?.name !== 'PNAME_LN' &&
				currentToken.tokenType?.name !== 'IRIREF') {
				continue
			}

			const iri = getIriFromToken(context.namespaces, currentToken);

			if (!iri) {
				continue;
			}

			let resolved = cache.get(iri);

			if (resolved === undefined) {
				resolved = this._vocabulary.hasSubject(graphs, iri) || this._vocabulary.store.hasGraph(iri);

				cache.set(iri, resolved);
			}

			if (resolved === false) {
				const message = `Unresolved IRI reference.`;

				diagnostics.push(this._createDiagnosticForToken(currentToken, message, severity));
			}
		}

		return diagnostics;
	}

	/**
	 * Get diagnostics for IRIs that do not follow the IRI shapes of the shapes graphs that apply to
	 * the document, and for problems in the IRI shapes of a document that is a shapes graph.
	 * @param context The document context; its statements are loaded.
	 */
	private async _getIriShapeDiagnostics(context: IDocumentContext): Promise<vscode.Diagnostic[]> {
		if (!this._iriShapes) {
			return [];
		}

		const [results, problems] = await Promise.all([
			this._iriShapes.validateDocument(context),
			this._iriShapes.getShapeProblems(context),
		]);

		return this._toIriShapeDiagnostics(context, results, problems);
	}

	/**
	 * Create the diagnostics of the IRI validation results of a document and of the problems in its
	 * IRI shapes.
	 * @param context The document context.
	 * @param results The validation results.
	 * @param problems The problems in the IRI shapes of the document.
	 */
	private _toIriShapeDiagnostics(context: IDocumentContext, results: readonly IriValidationResult[], problems: readonly IriShapeProblem[]): vscode.Diagnostic[] {
		return [
			...results.map(result => this._createIriResultDiagnostic(context, result)),
			...problems.map(problem => this._createIriShapeProblemDiagnostic(context, problem)),
		];
	}

	/**
	 * Create the diagnostic of an IRI validation result, where {@link IriShapeService.getResultRange}
	 * places it: on the value a result is about, else on the first place the resource is described,
	 * or at the start of the document for a result about the document.
	 * @param context The document context.
	 * @param result The validation result.
	 */
	private _createIriResultDiagnostic(context: IDocumentContext, result: IriValidationResult): vscode.Diagnostic {
		const range = this._iriShapes?.getResultRange(context, result);
		const diagnostic = new vscode.Diagnostic(this._toVscodeRange(range), result.message, ShaclDiagnosticsMapper.getDiagnosticSeverity(result.severity));

		diagnostic.code = result.code;
		diagnostic.source = 'Mentor';

		return diagnostic;
	}

	/**
	 * Create the diagnostic of a problem in the IRI shapes of a shape graph.
	 * @param context The context of the shape graph document.
	 * @param problem The problem.
	 */
	private _createIriShapeProblemDiagnostic(context: IDocumentContext, problem: IriShapeProblem): vscode.Diagnostic {
		const range = context.subjects.first(problem.focusNode);
		const diagnostic = new vscode.Diagnostic(this._toVscodeRange(range), problem.message, vscode.DiagnosticSeverity.Error);

		diagnostic.code = problem.code;
		diagnostic.source = 'Mentor';

		return diagnostic;
	}

	/**
	 * Convert a range of a document index to a vscode range; no range gives the start of the document.
	 * @param range The range.
	 */
	private _toVscodeRange(range: { start: { line: number; character: number }; end: { line: number; character: number } } | undefined): vscode.Range {
		if (!range) {
			return new vscode.Range(0, 0, 0, 0);
		}

		return new vscode.Range(range.start.line, range.start.character, range.end.line, range.end.character);
	}

	private _getSeverityLevel(setting: string, defaultValue: string): vscode.DiagnosticSeverity | null {
		const value = getConfig().get(setting, defaultValue);

		switch (value) {
			case 'Error':
				return vscode.DiagnosticSeverity.Error;
			case 'Warning':
				return vscode.DiagnosticSeverity.Warning;
			case 'Information':
				return vscode.DiagnosticSeverity.Information;
			case 'Hint':
				return vscode.DiagnosticSeverity.Hint;
			default:
				return null;
		}
	}

	private _getGraphsExcept(excludedGraphs: string[]): string[] {
		const excluded = new Set<string>(excludedGraphs);;

		return this._vocabulary.store.getGraphs().filter(g => !excluded.has(g));
	}

	private _createDiagnosticForToken(token: IToken, message: string, severity: vscode.DiagnosticSeverity = vscode.DiagnosticSeverity.Error, code?: string): vscode.Diagnostic {
		const position = getTokenPosition(token);
		const start = new vscode.Position(position.start.line, position.start.character);
		const end = new vscode.Position(position.end.line, position.end.character);

		const diagnostic = new vscode.Diagnostic(new vscode.Range(start, end), message, severity);

		if (code !== undefined) {
			diagnostic.code = code;
		}

		return diagnostic;
	}
}
