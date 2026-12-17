import * as vscode from 'vscode';
import { container } from 'tsyringe';
import { isTemplate } from 'triplate';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { termToString } from 'rdf-string';
import { RdfSyntax, RdfToken } from '@faubulous/mentor-rdf-parsers';
import { VocabularyRepository } from '@faubulous/mentor-rdf';
import { ServiceToken } from '@src/services/tokens';
import { LabelIriRule } from '@src/services/resource/label-iri-rule';
import { IKeybindingService, ISettingsService, IWorkspaceIndexerService } from '@src/services/core';
import { setActiveLanguage } from '@src/commands/document/select-active-language';
import { LanguageChoice } from './state/language-choice';
import { IDocumentContextService } from '@src/services/document/document-context-service.interface';
import { IDocumentTokenSource } from '@src/services/document/document-token-source.interface';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { EditOperation } from '@src/services/editing/edit-operation';
import { StatementValue } from '@src/services/editing/statement-value';
import { StatementValueSerializer } from '@src/services/editing/statement-value-serializer';
import { StatementTextSerializer } from '@src/services/editing/statement-text-serializer';
import { SynthesisInput } from '@src/services/editing/synthesis-context';
import { getLog } from '@src/utilities/vscode/log';
import { getConfig } from '@src/utilities/vscode/config';
import { getTokenAtPosition, tokensMatchText } from '@src/utilities/tokens';
import { isPlainLocalName } from '@src/utilities/prefixed-name';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { DocumentSyntaxError } from '@src/services/document/document-syntax-error';
import { WebviewComponentFactory } from '../../webview-component-factory';
import { ExecuteCommandMessage } from '../../webview-messaging';
import { ResourceIndex, ResourceIndexEntry, findCardResource, getEntry, typeIrisOf } from '@src/services/resource/resource-index';
import { ResourceViewBuilder } from '@src/services/resource/resource-view-builder';
import { ResourceCardService } from '@src/services/resource/resource-card-service';
import { EditorSnapshotService } from '../../services/editing/editor-snapshot-service';
import { PredicateRangeResolver } from '@src/services/vocabulary/predicate-range-resolver';
import { ManchesterSyntaxService } from '@src/services/vocabulary/manchester-syntax-service';
import { ClassExpressionTextReader } from '@src/services/editing/class-expression-text-reader';
import { DefinitionModifier, FORM_EDITOR_COMMANDS, FormEditorCommand, FormEditorKeybindings, getFormEditorCommandId } from './form-editor-command';
import { TermCatalogueService } from '@src/services/vocabulary/term-catalogue-service';
import { EditOutcome, FormEditorEditHandler } from './form-editor-edit-handler';
import { FormEditorHostMessage, FormEditorWebviewMessage } from './form-editor-messages';
import { getFormReadOnlyReason } from './form-editor-read-only';
import { DocumentProblem, DocumentSnapshot, ReadOnlyReason, ResourceCardBodyData, ResourceCardHeaderData } from './form-editor-model';
import { QuadContextCache } from './quad-context-cache';
import { reviveTerms } from '@src/utilities/rdf-terms';


/**
 * How many problems of a document a snapshot points at.
 */
const MAX_PROBLEMS = 20;

/**
 * How long the status bar tells how many references a rename changed, in milliseconds.
 */
const RENAME_REPORT_DURATION = 5000;

/**
 * The syntaxes the form editor can read. N3 is excluded because its formulas and rules have no
 * representation in a property form.
 */
const SUPPORTED_SYNTAXES: ReadonlySet<RdfSyntax> = new Set([
	RdfSyntax.Turtle,
	RdfSyntax.TriG,
	RdfSyntax.NTriples,
	RdfSyntax.NQuads
]);

/**
 * The key of the setting of the form editor that holds the properties whose text values are
 * Markdown.
 */
const MARKDOWN_PROPERTIES_SETTING = 'markdownProperties';

/**
 * The setting that tells which modifier adds cursors in the text editors of VS Code, which moves
 * going to a definition by a click to the other one.
 */
const MULTI_CURSOR_MODIFIER_SETTING = 'editor.multiCursorModifier';

/**
 * The settings that change how a document is shown, which rebuild the snapshot when they change.
 */
const RENDERING_SETTINGS = ['mentor.formEditor', 'mentor.predicates', 'mentor.definitionTree.labelStyle', 'mentor.definitionTree.defaultLanguageTag'];

/**
 * Serves one form editor tab. VS Code creates one webview panel per tab, so state is held per
 * session rather than per provider, and every subscription is disposed with the panel instead
 * of with the extension.
 */
export class FormEditorSession implements vscode.Disposable {
	private readonly _subscriptions: vscode.Disposable[] = [];

	private readonly _contextService: IDocumentContextService;

	private readonly _cards: ResourceCardService;

	private readonly _editHandler = new FormEditorEditHandler();

	private readonly _quadContexts = new QuadContextCache();

	private _tokenSource?: IDocumentTokenSource;

	private _index?: ResourceIndex;

	private _snapshot?: DocumentSnapshot;

	/**
	 * What the published snapshot was built from: the document version, its problems, the language
	 * it is read in and the version of the store its labels and glyphs were read from. A snapshot
	 * built from the same inputs again would be the same; a change of the settings clears it.
	 */
	private _snapshotKey?: string;

	/**
	 * How many snapshots were built, which numbers their revisions.
	 */
	private _revision = 0;

	/**
	 * Whether a refresh waits for the document to load, which answers the refreshes asked for
	 * meanwhile.
	 */
	private _refreshPending = false;

	/**
	 * Whether the webview said it is ready, so a snapshot posted to it is received. A snapshot
	 * built before is kept until then: posting it to a webview that is still loading only queues
	 * it, and the webview would receive and draw it twice.
	 */
	private _webviewReady = false;

	/**
	 * The snapshot last posted to the webview, which is not posted again.
	 */
	private _sentSnapshot?: DocumentSnapshot;


	private _disposed = false;

	/**
	 * Whether the form has the focus.
	 */
	private _focused = false;

	private readonly _onDidChangeFocus = new vscode.EventEmitter<boolean>();

	/**
	 * Fired when the form takes the focus or loses it, and when the session goes with the focus.
	 */
	readonly onDidChangeFocus = this._onDidChangeFocus.event;

	/**
	 * Create the session of a tab.
	 * @param _context The extension context, used to resolve webview assets.
	 * @param _document The document being edited.
	 * @param _panel The webview panel created by VS Code for this tab.
	 */
	constructor(
		private readonly _context: vscode.ExtensionContext,
		private readonly _document: vscode.TextDocument,
		private readonly _panel: vscode.WebviewPanel
	) {
		this._contextService = container.resolve<IDocumentContextService>(ServiceToken.DocumentContextService);
		this._cards = container.resolve<ResourceCardService>(ServiceToken.ResourceCardService);
	}

	/**
	 * The snapshot last built of the document, if any.
	 * @returns The snapshot.
	 */
	get snapshot(): DocumentSnapshot | undefined {
		return this._snapshot;
	}

	/**
	 * Whether the form has the focus.
	 * @returns `true` while it has.
	 */
	get focused(): boolean {
		return this._focused;
	}

	/**
	 * Whether the tab of the form is the active one of its group.
	 * @returns `true` while it is.
	 */
	get active(): boolean {
		return this._panel.active;
	}

	/**
	 * Run a command of the form editor on what has the focus in the form.
	 * @param command The command.
	 */
	runCommand(command: FormEditorCommand): void {
		this._postMessage({ id: 'RunCommand', command });
	}

	/**
	 * Render the webview and publish the first snapshot.
	 */
	async initialize(): Promise<void> {
		new WebviewComponentFactory(this._context, 'form-editor.js').configureWebview(this._panel.webview);

		// Let the page reach the webview before the document is loaded. The extension host sends its
		// messages to the workbench from a timer of its own, which runs before this one; loading a
		// large document keeps the host busy, and the webview would only start loading after it.
		await new Promise(resolve => setTimeout(resolve, 0));

		this._subscriptions.push(
			// Messages arrive as plain data; the RDF/JS terms of an edit are revived before it is read.
			this._panel.webview.onDidReceiveMessage((message: FormEditorWebviewMessage) => this._onDidReceiveMessage(reviveTerms(message))),
			this._panel.onDidChangeViewState(() => this._onDidChangeViewState()),
			vscode.workspace.onDidChangeConfiguration(event => this._onDidChangeConfiguration(event)),
			this._contextService.onDidChangeDocumentContext(context => {
				if (context?.uri.toString() === this._documentUri) {
					void this._refreshWhenLoaded();
				}
			})
		);

		this._subscribeToTokenSource();
		this._subscribeToSettings();
		this._subscribeToKeybindings();

		await this._contextService.activateContextForDocument(this._document);

		this._publishSnapshot();
	}

	/**
	 * Reveal a resource in this editor: its own card, or the card it is written in.
	 * @param resource The resource to scroll to.
	 */
	revealResource(resource: NamedNode | BlankNode): void {
		const card = this._cardResourceOf(resource);

		if (card) {
			this._postMessage({ id: 'ScrollToResource', resource: card });
		}
	}

	/**
	 * Narrow this editor to the resources the definition tree lists under a node: their own cards,
	 * or the cards they are written in.
	 * @param label The label of the node.
	 * @param resources The resources listed under it.
	 */
	filterResources(label: string, resources: (NamedNode | BlankNode)[]): void {
		const cards = new Map<string, NamedNode | BlankNode>();

		for (const resource of resources) {
			const card = this._cardResourceOf(resource);

			if (card) {
				cards.set(termToString(card), card);
			}
		}

		this._postMessage({ id: 'FilterResources', label, resources: Array.from(cards.values()) });
	}

	/**
	 * Find the resource of the document a name stands for: a resource named by an IRI, or a blank
	 * node by its identifier, as the definition tree names them. The document decides, not the
	 * spelling of the name.
	 * @param name The IRI or the blank node identifier.
	 * @returns The resource, or `undefined` when the document describes none by that name.
	 */
	resourceNamed(name: string): NamedNode | BlankNode | undefined {
		if (!this._index) {
			return undefined;
		}

		const candidates = [RdfDataFactory.namedNode(name), RdfDataFactory.blankNode(name)];

		return candidates.find(candidate => getEntry(this._index!, candidate) !== undefined);
	}

	/**
	 * Find the resource whose card shows a resource. Before the document is indexed, every resource
	 * is taken to have a card of its own.
	 * @param resource The resource.
	 * @returns The resource with the card, or `undefined` when the document shows no card for it.
	 */
	private _cardResourceOf(resource: NamedNode | BlankNode): NamedNode | BlankNode | undefined {
		return this._index ? findCardResource(this._index, resource) : resource;
	}

	/**
	 * Apply the operations of one user action to the document. The document takes over the parse
	 * of the edited text, and the new snapshot is published before the confirmation, so the
	 * webview never renders a confirmed edit against stale data. A stale edit gets a fresh
	 * snapshot along with the rejection, so the form catches up with the document.
	 * @param editId The identifier of the edit, echoed in the answer.
	 * @param baseVersion The document version the operations were built against.
	 * @param operations The operations.
	 * @returns The outcome.
	 */
	async applyEdit(editId: string, baseVersion: number, operations: EditOperation[]): Promise<EditOutcome> {
		const context = this._getTokenizedContext();

		if (!context) {
			return this._rejectEdit(editId, { ok: false, problem: { kind: 'readOnly' }, detail: 'The document has no tokenized context.' });
		}

		const rename = await this._labelRenameOf(context, baseVersion, operations);
		const outcome = await this._editHandler.handle({ editId, baseVersion, operations }, {
			document: this._document,
			context,
			tokenSource: this._tokenSource,
			quadContexts: this._quadContexts
		}, rename?.edit);

		if (!outcome.ok) {
			return this._rejectEdit(editId, outcome);
		}

		// The card takes its state along to the new IRI before the snapshot shows it under that IRI.
		if (rename?.edit && outcome.joined) {
			this._reportRename(rename.resource, rename.iri, rename.edit);
		}

		await this._publishEditedSnapshot(context);

		this._postMessage({ id: 'EditApplied', editId, version: outcome.version });

		if (rename?.edit && !outcome.joined) {
			// The rename touches the text the edit changed, so it follows the edit as one of its own.
			await this.renameResource(rename.resource, rename.iri);
		} else if (rename?.kept) {
			vscode.window.setStatusBarMessage(rename.kept, RENAME_REPORT_DURATION);
		}

		return outcome;
	}

	/**
	 * The rename the label rule asks for when an edit gives a label: a class or property that is
	 * still named `NewResource…` takes the IRI its label gives, in the edit that gives the label.
	 * An IRI already in use is left as it is, as it may be referenced where no rename reaches; its
	 * label row offers the rename instead. An IRI already defined in the workspace is not taken,
	 * as that would make two resources one.
	 * @param context The context of the document.
	 * @param baseVersion The document version the operations were built against.
	 * @param operations The operations of the edit.
	 * @returns The rename with its edit, the reason the IRI is kept, or `undefined` for none.
	 */
	private async _labelRenameOf(context: TurtleDocument, baseVersion: number, operations: readonly EditOperation[]): Promise<LabelRename | undefined> {
		const named = this._placeholderLabelOf(context, operations);

		if (!named) {
			return undefined;
		}

		if (await this._isDefined(named.iri)) {
			return { ...named, kept: `${this._writtenNameOf(named.resource)} keeps its IRI: ${this._writtenNameOf(RdfDataFactory.namedNode(named.iri), named.resource)} is already defined.` };
		}

		const edit = await this._renameEditOf(named.resource, named.iri);

		// The rename is joined to an edit of the version it was built against, or to none.
		if (!(edit instanceof vscode.WorkspaceEdit) || this._document.version !== baseVersion) {
			return undefined;
		}

		return { ...named, edit };
	}

	/**
	 * Find the label an edit gives a class or property that is still named `NewResource…`, and the
	 * IRI it gives the resource: that of a label in the language the document is read in, else the
	 * first. Read before the edit, from what the edit changes.
	 * @param context The context of the document.
	 * @param operations The operations of the edit.
	 * @returns The resource and its new IRI, or `undefined` where the edit names none.
	 */
	private _placeholderLabelOf(context: TurtleDocument, operations: readonly EditOperation[]): { resource: NamedNode; iri: string } | undefined {
		const labelPredicates = new Set(context.predicates.label);

		for (const operation of operations) {
			if (operation.op !== 'setValues' || operation.subject.termType !== 'NamedNode' || !labelPredicates.has(operation.predicate)) {
				continue;
			}

			const iri = this._placeholderIriOf(operation.subject, operation.values, context.activeLanguageTag ?? '');

			if (iri) {
				return { resource: operation.subject, iri };
			}
		}

		return undefined;
	}

	/**
	 * The IRI the label rule gives a class or property still named `NewResource…` for the labels an
	 * edit gives it.
	 * @param resource The resource.
	 * @param values The values the edit gives the label predicate.
	 * @param language The language the document is read in, empty for none.
	 * @returns The IRI, or `undefined` for a resource the rule leaves, or a label that gives none.
	 */
	private _placeholderIriOf(resource: NamedNode, values: readonly StatementValue[], language: string): string | undefined {
		const localPart = this._snapshot?.resources.find(candidate => candidate.subject.equals(resource))?.localPart;
		const entry = this._index ? getEntry(this._index, resource) : undefined;
		const letterCase = entry ? LabelIriRule.caseOf(typeIrisOf(entry)) : undefined;

		if (!localPart || !letterCase || !LabelIriRule.isPlaceholder(localPart)) {
			return undefined;
		}

		const labels = values.flatMap(value => value.kind === 'term' && value.term.termType === 'Literal' ? [value.term] : []);
		const label = labels.find(candidate => candidate.language === language) ?? labels[0];

		return label ? LabelIriRule.iriOf(resource.value, localPart, label.value, letterCase) : undefined;
	}

	/**
	 * Whether a resource is defined under an IRI anywhere in the workspace or the vocabularies
	 * Mentor bundles, read once the workspace is indexed.
	 * @param iri The IRI.
	 * @returns `true` where a document describes a resource under it.
	 */
	private async _isDefined(iri: string): Promise<boolean> {
		await _resolveIfRegistered<IWorkspaceIndexerService>(ServiceToken.WorkspaceIndexerService)?.waitForIndexed();

		return Object.values(this._contextService.contexts).some(context => !context.isTemporary && context.subjects.has(iri));
	}

	/**
	 * Rename a resource as F2 does, with Mentor's rename provider: its IRI gets another local part
	 * wherever the workspace writes it, as one edit that one undo takes back. The namespace of the
	 * IRI stays, as the provider renames by the local part. The status bar tells what was renamed,
	 * and the webview the IRI the resource has now. A rename the label row offers is not made to an
	 * IRI a resource of the workspace is defined under already.
	 * @param resource The resource.
	 * @param iri The new IRI.
	 * @param onlyIfFree Whether the IRI must not be defined in the workspace yet.
	 */
	async renameResource(resource: NamedNode, iri: string, onlyIfFree = false): Promise<void> {
		await this._waitUntilLoaded();

		if (iri === resource.value) {
			return;
		}

		if (onlyIfFree && await this._isDefined(iri)) {
			void vscode.window.showErrorMessage(`${this._writtenNameOf(resource)} cannot be renamed to ${this._writtenNameOf(RdfDataFactory.namedNode(iri), resource)}: a resource is defined under that IRI already.`);

			return;
		}

		const edit = await this._renameEditOf(resource, iri);

		if (typeof edit === 'string') {
			void vscode.window.showErrorMessage(edit);

			return;
		}

		if (!edit || !(await vscode.workspace.applyEdit(edit))) {
			void vscode.window.showErrorMessage(`${this._writtenNameOf(resource)} could not be renamed.`);

			return;
		}

		this._reportRename(resource, iri, edit);
	}

	/**
	 * Ask Mentor's rename provider for the edit that renames a resource to another IRI in its
	 * namespace.
	 * @param resource The resource.
	 * @param iri The new IRI.
	 * @returns The edit; why the IRI cannot be given; or `undefined` where the document does not
	 * write the resource or the provider cannot rename it.
	 */
	private async _renameEditOf(resource: NamedNode, iri: string): Promise<vscode.WorkspaceEdit | string | undefined> {
		const context = this._getTokenizedContext();
		const listItem = this._snapshot?.resources.find(candidate => candidate.subject.equals(resource));

		if (!context || !listItem?.localPart) {
			return undefined;
		}

		const namespace = resource.value.slice(0, resource.value.length - listItem.localPart.length);

		if (!iri.startsWith(namespace)) {
			return `${resource.value} cannot be renamed to ${iri}: only the local part after ${namespace} can change.`;
		}

		const localPart = iri.slice(namespace.length);

		if (!isPlainLocalName(localPart)) {
			return `'${localPart}' cannot be the local part of an IRI: it starts with a letter or '_' and holds letters, digits, '_', '-' and '.'.`;
		}

		const position = tokensMatchText(context.tokens, this._document.getText()) ? _renamePositionOf(context, resource.value, listItem.prefixedName !== undefined) : undefined;
		const edit = position ? await this._renameEditAt(position, localPart) : undefined;

		return edit && edit.size > 0 ? edit : undefined;
	}

	/**
	 * Tell the status bar what a rename changed, and the webview the IRI the resource has now, so its
	 * card keeps its state.
	 * @param resource The resource before the rename.
	 * @param iri The IRI it has now.
	 * @param edit The edit of the rename.
	 */
	private _reportRename(resource: NamedNode, iri: string, edit: vscode.WorkspaceEdit): void {
		const renamed = RdfDataFactory.namedNode(iri);

		vscode.window.setStatusBarMessage(_renameReport(this._writtenNameOf(resource), this._writtenNameOf(renamed, resource), edit), RENAME_REPORT_DURATION);
		this._postMessage({ id: 'ResourceRenamed', resource, renamed });
	}

	/**
	 * The name of a resource of the document as the form writes it: its prefixed name, else its IRI.
	 * @param resource The resource.
	 * @param before The resource it was named before a rename, whose prefix a new IRI keeps.
	 * @returns The name.
	 */
	private _writtenNameOf(resource: NamedNode, before: NamedNode = resource): string {
		const listItem = this._snapshot?.resources.find(candidate => candidate.subject.equals(before));

		return listItem ? LabelIriRule.nameOf(listItem, resource.value) : resource.value;
	}

	dispose(): void {
		if (this._disposed) {
			return;
		}

		this._disposed = true;
		this._setFocused(false);
		this._onDidChangeFocus.dispose();

		for (const subscription of this._subscriptions) {
			subscription.dispose();
		}

		this._subscriptions.length = 0;
	}

	/**
	 * Take note that the form took the focus or lost it.
	 * @param focused Whether it has the focus.
	 */
	private _setFocused(focused: boolean): void {
		if (this._focused !== focused) {
			this._focused = focused;
			this._onDidChangeFocus.fire(focused);
		}
	}

	/**
	 * The string form of the document URI, used to filter events.
	 * @returns The URI.
	 */
	private get _documentUri(): string {
		return this._document.uri.toString();
	}

	/**
	 * Rebuild the snapshot when the token source delivers a parse of the document, once its
	 * triples are loaded. The parse of an edit made through the form is published right away; the
	 * delivery that follows it brings the labels read from the reloaded store.
	 */
	private _subscribeToTokenSource(): void {
		if (!container.isRegistered(ServiceToken.DocumentTokenSource)) {
			return;
		}

		this._tokenSource = container.resolve<IDocumentTokenSource>(ServiceToken.DocumentTokenSource);

		this._subscriptions.push(
			this._tokenSource.onDidDeliverTokens(delivery => {
				if (delivery.uri === this._documentUri) {
					void this._refreshWhenLoaded();
				}
			})
		);
	}

	/**
	 * Rebuild the snapshot when the language the labels are read in changes.
	 */
	private _subscribeToSettings(): void {
		if (!container.isRegistered(ServiceToken.SettingsService)) {
			return;
		}

		const settings = container.resolve<ISettingsService>(ServiceToken.SettingsService);

		this._subscriptions.push(settings.onDidChange('view.activeLanguage', () => void this._refreshWhenLoaded()));
	}

	/**
	 * Tell the webview the keys anew when the user changes their keybindings.
	 */
	private _subscribeToKeybindings(): void {
		const keybindings = _resolveIfRegistered<IKeybindingService>(ServiceToken.KeybindingService);

		if (keybindings) {
			this._subscriptions.push(keybindings.onDidChange(() => void this._publishKeybindings()));
		}
	}

	/**
	 * Tell the webview the keys that run the commands of the form editor, which its menus and its
	 * status line show.
	 */
	private async _publishKeybindings(): Promise<void> {
		const service = _resolveIfRegistered<IKeybindingService>(ServiceToken.KeybindingService);

		if (!service || !this._webviewReady) {
			return;
		}

		const keys = await service.getKeybindings(FORM_EDITOR_COMMANDS.map(command => getFormEditorCommandId(command)));
		const keybindings: FormEditorKeybindings = {};

		for (const command of FORM_EDITOR_COMMANDS) {
			const key = keys[getFormEditorCommandId(command)];

			if (key !== undefined) {
				keybindings[command] = key;
			}
		}

		this._postMessage({ id: 'Keybindings', keybindings, definitionModifier: _definitionModifier() });
	}

	/**
	 * Handle a message from the webview.
	 * @param message The message.
	 */
	private async _onDidReceiveMessage(message: FormEditorWebviewMessage): Promise<void> {
		switch (message.id) {
			case 'Ready':
				// A webview loaded anew, after it was hidden, has none of the snapshots sent before.
				this._webviewReady = true;
				this._sentSnapshot = undefined;
				this._publishSnapshot();
				void this._publishKeybindings();
				break;
			case 'ResourceRequest':
				if (message.source === 'store') {
					this._publishStoreResources(message.resources);
				} else {
					this._publishDocumentResources(message.resources);
				}
				break;
			case 'ApplyEdit':
				await this.applyEdit(message.editId, message.baseVersion, message.operations);
				break;
			case 'RevealInTextEditor':
				await this._revealInTextEditor(message.position.line, message.position.character);
				break;
			case 'ShowUsages':
				await this._showUsages(message.position.line, message.position.character);
				break;
			case 'ChooseLanguage':
				this._chooseLanguage(message.choice);
				break;
			case 'RenameResource':
				await this.renameResource(message.resource, message.iri, message.onlyIfFree);
				break;
			case 'RemoveResource':
				await this.removeResource(message.resource);
				break;
			case 'TermSearch':
				await this._answerTermSearch(message);
				break;
			case 'WorkspaceLanguagesRequest':
				await this._answerWorkspaceLanguages(message);
				break;
			case 'PredicateRangeRequest':
				this._answerPredicateRange(message);
				break;
			case 'CopyValues':
				await this._copyValues(message.version, message.values);
				break;
			case 'ReadPastedValues':
				this._answerPastedValues(message.requestId, message.text);
				break;
			case 'ReadClassExpressions':
				this._answerClassExpressions(message);
				break;
			case 'RevealOffset':
				await this._revealOffset(message.version, message.offset);
				break;
			case 'CopyResource':
				await this._copyResource(message.resource, message.cut);
				break;
			case 'CopyStatement':
				await this._copyStatement(message);
				break;
			case 'ReadPastedProperties':
				this._answerPastedProperties(message.requestId, message.text);
				break;
			case 'ReadClipboard':
				await this._answerClipboardText(message.requestId);
				break;
			case 'PasteResources':
				await this._pasteResources(message.position);
				break;
			case 'FocusChanged':
				this._setFocused(message.focused);
				break;
			case 'ExecuteCommand': {
				const command = message as ExecuteCommandMessage;

				await vscode.commands.executeCommand(command.command, ...(command.args ?? []));
				break;
			}
			default:
				break;
		}
	}

	/**
	 * Keep the document context of the focused tab active so that the definition tree and the
	 * language selection follow the document the user is looking at.
	 */
	private _onDidChangeViewState(): void {
		if (this._panel.active) {
			void this._contextService.activateContextForDocument(this._document);
		}
	}

	/**
	 * Refresh when a setting that affects rendering changed.
	 * @param event The configuration that changed.
	 */
	private _onDidChangeConfiguration(event: vscode.ConfigurationChangeEvent): void {
		if (RENDERING_SETTINGS.some(section => event.affectsConfiguration(section))) {
			this._rebuildWhenLoaded();
		}

		if (event.affectsConfiguration(MULTI_CURSOR_MODIFIER_SETTING)) {
			void this._publishKeybindings();
		}
	}

	/**
	 * Make the language chosen in the language menu of the form the one the document is read in, as
	 * Mentor's language selection does, or show the values of every language, which leaves the
	 * language of the document as it is, and tell the webview which. The snapshot is built again
	 * when a language was chosen, which the setting announcing it does not tell when another
	 * document chose the same language before.
	 * @param choice The language, or every language.
	 */
	private _chooseLanguage(choice: LanguageChoice): void {
		const context = this._contextService.contexts[this._documentUri];

		if (choice.kind === 'language' && context) {
			setActiveLanguage(context, choice.language);
		}

		this._postMessage({ id: 'LanguagePicked', allLanguages: choice.kind === 'allLanguages' });

		if (choice.kind === 'language') {
			void this._refreshWhenLoaded();
		}
	}

	/**
	 * Rebuild the snapshot even from the same inputs, as a change of the settings changes how the
	 * same document is shown.
	 */
	private _rebuildWhenLoaded(): void {
		this._snapshotKey = undefined;

		void this._refreshWhenLoaded();
	}

	/**
	 * Publish a snapshot once the document is loaded. The triples of a parse are loaded into the
	 * store after the parse is delivered, and the labels and glyphs of a snapshot are read from the
	 * store, so a snapshot built before would show those of the text before. A refresh asked for
	 * while one waits is answered by it.
	 */
	private async _refreshWhenLoaded(): Promise<void> {
		if (this._refreshPending || this._disposed) {
			return;
		}

		this._refreshPending = true;

		try {
			await this._waitUntilLoaded();
		} finally {
			this._refreshPending = false;
		}

		this._publishSnapshot();
	}

	/**
	 * Publish the snapshot of the document an edit was applied to. The triples of the edited text
	 * are loaded as its parse is delivered, and the snapshot waits for the inference over them, so
	 * it is built once, with the labels and the types the edit brings. Where the document changed
	 * again meanwhile, its text is parsed now, so that the webview has a snapshot of the version an
	 * edit is confirmed for before the confirmation.
	 * @param context The context of the document.
	 */
	private async _publishEditedSnapshot(context: TurtleDocument): Promise<void> {
		await this._waitUntilLoaded();

		if (this._disposed) {
			return;
		}

		this._editHandler.ensureFreshTokens({ document: this._document, context, tokenSource: this._tokenSource }, this._document.getText());
		this._publishSnapshot();
	}

	/**
	 * Wait until the document is loaded, the parse delivered last included.
	 */
	private async _waitUntilLoaded(): Promise<void> {
		while (this._contextService.isLoading(this._documentUri)) {
			await this._contextService.waitUntilLoaded(this._documentUri);
		}
	}


	/**
	 * Ask Mentor's rename provider for the edit that renames the IRI written at a position.
	 * @param position The position of a written reference of the IRI.
	 * @param localPart The new local part.
	 * @returns The edit, or `undefined` when the provider cannot rename there.
	 */
	private async _renameEditAt(position: vscode.Position, localPart: string): Promise<vscode.WorkspaceEdit | undefined> {
		try {
			return await vscode.commands.executeCommand<vscode.WorkspaceEdit>('vscode.executeDocumentRenameProvider', this._document.uri, position, localPart);
		} catch {
			return undefined;
		}
	}

	/**
	 * Build and post a snapshot of the document, unless the one built last was built from the
	 * same inputs.
	 */
	private _publishSnapshot(): void {
		if (this._disposed) {
			return;
		}

		const context = this._getTokenizedContext();

		if (!context) {
			this._postMessage({ id: 'DocumentSnapshot', snapshot: this._buildEmptySnapshot('unsupportedSyntax') });

			return;
		}

		const text = this._document.getText();

		// The parse of an earlier text: its offsets are not those of this version, so the snapshot
		// of the last parse stays until the parse of this version is delivered. A template is shown
		// without its statements, and so without offsets.
		if (!isTemplate(text) && !tokensMatchText(context.tokens, text)) {
			this._sendSnapshot();

			return;
		}

		const syntaxErrors = context.getSyntaxErrors(text);
		const readOnly = getFormReadOnlyReason(text, syntaxErrors);
		const problems = this._toProblems(syntaxErrors);
		const key = `${this._document.version}|${this._getVocabulary()?.store.version ?? ''}|${context.activeLanguageTag ?? ''}|${readOnly ?? ''}|${JSON.stringify(problems)}`;

		if (!this._snapshot || key !== this._snapshotKey) {
			this._rebuildSnapshot(context, readOnly, problems, key);
		}

		this._sendSnapshot();
	}

	/**
	 * Build the snapshot of the current document version and keep it, with the index it was built
	 * from, for the statements the webview asks for.
	 * @param context The context of the document.
	 * @param readOnly Why the document cannot be edited, if it cannot.
	 * @param problems The problems of the document.
	 * @param key What the snapshot is built from.
	 */
	private _rebuildSnapshot(context: TurtleDocument, readOnly: ReadOnlyReason | undefined, problems: DocumentProblem[], key: string): void {
		const result = new EditorSnapshotService({
			version: this._document.version,
			revision: ++this._revision,
			uri: this._documentUri,
			quadContexts: readOnly === 'template' ? [] : this._quadContexts.get(context),
			context,
			readOnly,
			problems,
			countUsages: iri => this._cards.countUsages(iri),
			shownTypesOf: resource => this._cards.getShownTypes(context.graphs, resource),
			markdownPredicates: getConfig('formEditor').get<string[]>(MARKDOWN_PROPERTIES_SETTING, [])
		}).build();

		this._index = result.index;
		this._snapshot = result.snapshot;
		this._snapshotKey = key;
	}

	/**
	 * Post the kept snapshot, once the webview is ready and unless it was posted already.
	 */
	private _sendSnapshot(): void {
		const snapshot = this._snapshot;

		if (!snapshot || !this._webviewReady || snapshot === this._sentSnapshot) {
			return;
		}

		this._sentSnapshot = snapshot;
		this._postMessage({ id: 'DocumentSnapshot', snapshot });
	}

	/**
	 * Answer a request for the statements about resources as the document states them, editable
	 * where the document can be written, with the card headers of those the snapshot does not list:
	 * the blank nodes written inside another resource. A resource the document does not define is
	 * missing, without falling back to the store.
	 * @param requested The resources.
	 */
	private _publishDocumentResources(requested: (NamedNode | BlankNode)[]): void {
		const context = this._getTokenizedContext();

		if (!this._index || !this._snapshot || !context) {
			return;
		}

		const views = new ResourceViewBuilder(this._index, context, this._cards.getIndexOptions(context.graphs));
		const listed = new Set(this._snapshot.resources.map(resource => termToString(resource.subject)));
		const cardBodies: ResourceCardBodyData[] = [];
		const cardHeaders: ResourceCardHeaderData[] = [];
		const missing: (NamedNode | BlankNode)[] = [];

		for (const resource of requested) {
			const entry = getEntry(this._index, resource);

			if (!entry) {
				missing.push(resource);
				continue;
			}

			cardBodies.push(views.buildCardBody(entry));

			if (!listed.has(termToString(resource))) {
				cardHeaders.push(views.buildListItem(entry));
			}
		}

		this._postMessage({ id: 'ResourceResponse', revision: this._snapshot.revision, cardBodies, cardHeaders, missing });
	}

	/**
	 * Answer a request for what the store states about resources the document does not define:
	 * their card headers, with the usage count the snapshot adds to those of the document, and their
	 * statements, which only read. The store is read across all its graphs, as the hover
	 * of the text editor reads it.
	 * @param requested The resources.
	 */
	private _publishStoreResources(requested: (NamedNode | BlankNode)[]): void {
		const context = this._getTokenizedContext();

		if (!this._snapshot || !context) {
			return;
		}

		const cardBodies: ResourceCardBodyData[] = [];
		const cardHeaders: ResourceCardHeaderData[] = [];
		const missing: (NamedNode | BlankNode)[] = [];

		for (const resource of requested) {
			const card = this._cards.getStoreCard(resource, context);

			if (card) {
				cardBodies.push(card.cardBody);
				cardHeaders.push(card.cardHeader);
			} else {
				missing.push(resource);
			}
		}

		this._postMessage({ id: 'ResourceResponse', revision: this._snapshot.revision, cardBodies, cardHeaders, missing, source: 'store' });
	}

	/**
	 * The types of a resource the document defines, asserted and inferred, whose shapes tell what
	 * values its predicates take.
	 * @param entry The resource.
	 * @returns The type IRIs, each once.
	 */
	private _typesOf(entry: ResourceIndexEntry): string[] {
		return this._cards.getTypes(entry, this._getTokenizedContext()?.graphs);
	}

	/**
	 * The vocabulary repository over the store, when there is one.
	 * @returns The repository.
	 */
	private _getVocabulary(): VocabularyRepository | undefined {
		return container.isRegistered(ServiceToken.VocabularyRepository)
			? container.resolve<VocabularyRepository>(ServiceToken.VocabularyRepository)
			: undefined;
	}

	/**
	 * Remove a resource with all its statements from the document, as one edit that one undo takes
	 * back, once the user confirms it: the blocks of statements about it go with the blank nodes
	 * written in them, and the statements of other resources that refer to it stay.
	 * @param resource The resource.
	 * @returns Whether the resource was removed.
	 */
	async removeResource(resource: NamedNode | BlankNode): Promise<boolean> {
		const entry = this._index ? getEntry(this._index, resource) : undefined;

		if (!entry || this._snapshot?.readOnly !== undefined) {
			return false;
		}

		const name = this._nameOf(resource);
		const count = entry.quads.length;
		const answer = await vscode.window.showWarningMessage(`Remove ${name}?`, { modal: true, detail: `Its ${count} ${count === 1 ? 'statement is' : 'statements are'} removed from the document. Statements of other resources that refer to it stay.` }, 'Remove');

		if (answer !== 'Remove') {
			return false;
		}

		return this._applyRemoval(resource);
	}

	/**
	 * Remove a resource with all its statements from the document, as one edit that one undo takes
	 * back, telling the user where it could not be removed.
	 * @param resource The resource.
	 * @returns Whether the resource was removed.
	 */
	private async _applyRemoval(resource: NamedNode | BlankNode): Promise<boolean> {
		const context = this._getTokenizedContext();
		const name = this._nameOf(resource);

		if (!context || this._snapshot?.readOnly !== undefined) {
			return false;
		}

		const operations: EditOperation[] = [{ op: 'removeResource', subject: resource }];
		const outcome = await this._editHandler.handle({ editId: `remove-${Date.now()}`, baseVersion: this._document.version, operations }, {
			document: this._document,
			context,
			tokenSource: this._tokenSource,
			quadContexts: this._quadContexts
		});

		if (!outcome.ok) {
			getLog().info(`Form editor could not remove ${name} (${outcome.problem.kind})${outcome.detail ? `: ${outcome.detail}` : ''}`);
			void vscode.window.showErrorMessage(`${name} could not be removed.`);

			return false;
		}

		await this._publishEditedSnapshot(context);

		return true;
	}

	/**
	 * Write the Turtle on the clipboard into the document as it is, where a new resource would go,
	 * as one edit that one undo takes back, telling the user where it could not be written.
	 * @param position Where the text goes among the resources.
	 */
	private async _pasteResources(position: Extract<FormEditorWebviewMessage, { id: 'PasteResources' }>['position']): Promise<void> {
		const context = this._getTokenizedContext();
		const text = await vscode.env.clipboard.readText();

		if (!context || this._snapshot?.readOnly !== undefined || text.trim() === '') {
			return;
		}

		const operations: EditOperation[] = [{ op: 'pasteResources', text, ...position }];
		const outcome = await this._editHandler.handle({ editId: `paste-${Date.now()}`, baseVersion: this._document.version, operations }, {
			document: this._document,
			context,
			tokenSource: this._tokenSource,
			quadContexts: this._quadContexts
		});

		if (!outcome.ok) {
			getLog().info(`Form editor could not paste into ${this._documentUri} (${outcome.problem.kind})${outcome.detail ? `: ${outcome.detail}` : ''}`);
			void vscode.window.showErrorMessage(outcome.problem.kind === 'unreadablePaste' ? 'The clipboard holds no Turtle the document can read.' : 'The clipboard could not be pasted here.');

			return;
		}

		await this._publishEditedSnapshot(context);
	}

	/**
	 * The name the user knows a resource by: its label, else its prefixed name or its IRI.
	 * @param resource The resource.
	 * @returns The name.
	 */
	private _nameOf(resource: NamedNode | BlankNode): string {
		const listItem = this._snapshot?.resources.find(candidate => candidate.subject.equals(resource));

		return listItem?.hasLabel ? listItem.label ?? '' : listItem?.prefixedName ?? (resource.termType === 'NamedNode' ? resource.value : `_:${resource.value}`);
	}

	/**
	 * Put a resource on the clipboard as Turtle, its blocks as the document writes them, and remove
	 * it from the document where it is cut.
	 * @param resource The resource.
	 * @param cut Whether the resource is removed after it is copied.
	 */
	private async _copyResource(resource: NamedNode | BlankNode, cut: boolean): Promise<void> {
		const serializer = this._statementTextSerializer();
		const text = serializer?.serializeResource(resource);

		if (text === undefined) {
			return;
		}

		await vscode.env.clipboard.writeText(text);

		if (cut) {
			await this._applyRemoval(resource);
		}
	}

	/**
	 * Put the values of a property on the clipboard as one Turtle statement.
	 * @param message The subject, the predicate and the values, by their anchors in a version.
	 */
	private async _copyStatement(message: Extract<FormEditorWebviewMessage, { id: 'CopyStatement' }>): Promise<void> {
		const serializer = message.version === this._document.version ? this._statementTextSerializer() : undefined;

		try {
			if (serializer) {
				await vscode.env.clipboard.writeText(serializer.serializeStatement(message.subject, message.predicate, message.values));
			}
		} catch (error) {
			getLog().info(`Form editor could not copy a statement in ${this._documentUri}: ${String(error)}`);
		}
	}

	/**
	 * Answer a request to read pasted Turtle as the properties of the first resource it describes.
	 * @param requestId The request.
	 * @param text The text.
	 */
	private _answerPastedProperties(requestId: number, text: string): void {
		const properties = this._statementTextSerializer()?.deserializeProperties(text);

		this._postMessage({ id: 'PastedProperties', requestId, properties });
	}

	/**
	 * Answer a request for the text on the clipboard.
	 * @param requestId The request.
	 */
	private async _answerClipboardText(requestId: number): Promise<void> {
		const text = await vscode.env.clipboard.readText();

		this._postMessage({ id: 'ClipboardText', requestId, text });
	}

	/**
	 * Answer a search of a picker with the terms of the workspace that match it, best first: those
	 * that fit the statement they are picked for before the others, where the search tells it, by
	 * the types of its resource as the document states them. Without a term catalogue or a document
	 * context, the answer offers none, so the picker does not wait for it.
	 * @param search The search.
	 */
	private async _answerTermSearch(search: Extract<FormEditorWebviewMessage, { id: 'TermSearch' }>): Promise<void> {
		const catalogue = _resolveIfRegistered<TermCatalogueService>(ServiceToken.TermCatalogueService);
		const context = this._getTokenizedContext();
		const entry = search.statement?.subject && this._index ? getEntry(this._index, search.statement.subject) : undefined;
		const options = catalogue && context ? await catalogue.search(search, context, entry ? this._typesOf(entry) : undefined) : [];
		const manchester = search.manchester && context ? _resolveIfRegistered<ManchesterSyntaxService>(ServiceToken.ManchesterSyntaxService) : undefined;
		// The names are written as the form shows them: labels of several words without quotes.
		const named = manchester ? options.map(option => ({
			...option,
			manchesterName: manchester.writeNames([option.subject.value], context!)[0].text,
			manchesterUniqueName: manchester.writeName(option.subject.value, context!).text
		})) : options;

		this._postMessage({ id: 'TermSearchResult', requestId: search.requestId, options: named });
	}

	/**
	 * Put values on the clipboard as the document writes them. Values referred to by their anchors
	 * in another version than the document's, or no longer there, leave the clipboard as it is.
	 * @param version The version the anchors of the values are of.
	 * @param values The values.
	 */
	private async _copyValues(version: number, values: StatementValue[]): Promise<void> {
		const serializer = version === this._document.version ? this._valueSerializer() : undefined;

		try {
			if (serializer) {
				await vscode.env.clipboard.writeText(serializer.serialize(values));
			}
		} catch (error) {
			getLog().info(`Form editor could not copy values in ${this._documentUri}: ${String(error)}`);
		}
	}

	/**
	 * Answer a request to read pasted text as values, with the prefixes the document declares.
	 * @param requestId The request.
	 * @param text The text.
	 */
	private _answerPastedValues(requestId: number, text: string): void {
		const values = this._valueSerializer()?.deserialize(text);

		this._postMessage({ id: 'PastedValues', requestId, values });
	}

	/**
	 * Answer a request to read the text of a class expression of a row, typed in the Manchester
	 * syntax, as values of its statement. Without a store, nothing reads.
	 * @param request The request.
	 */
	private _answerClassExpressions(request: Extract<FormEditorWebviewMessage, { id: 'ReadClassExpressions' }>): void {
		const manchester = _resolveIfRegistered<ManchesterSyntaxService>(ServiceToken.ManchesterSyntaxService);
		const context = this._getTokenizedContext();

		if (!manchester || !context) {
			this._postMessage({ id: 'ClassExpressionsRead', requestId: request.requestId, tokens: [], problems: [] });

			return;
		}

		const reader = new ClassExpressionTextReader(manchester, context, this._index);
		const read = reader.read(request.text, request.subject, request.predicate, request.kind, request.caret, request.anchors, request.names);

		this._postMessage({ id: 'ClassExpressionsRead', requestId: request.requestId, ...read });
	}

	/**
	 * The serializer of the values of the document, over the document as an edit reads it.
	 * @returns The serializer, or `undefined` where the document cannot be edited.
	 */
	private _valueSerializer(): StatementValueSerializer | undefined {
		const input = this._synthesisInput();

		return input ? new StatementValueSerializer(input) : undefined;
	}

	/**
	 * The serializer of the resources and statements of the document, over the document as an edit
	 * reads it.
	 * @returns The serializer, or `undefined` where the document cannot be edited.
	 */
	private _statementTextSerializer(): StatementTextSerializer | undefined {
		const input = this._synthesisInput();

		return input ? new StatementTextSerializer(input) : undefined;
	}

	/**
	 * The document as an edit reads it.
	 * @returns The input of an edit, or `undefined` where the document cannot be edited.
	 */
	private _synthesisInput(): SynthesisInput | undefined {
		const context = this._getTokenizedContext();
		const input = context ? this._editHandler.readInput({ document: this._document, context, tokenSource: this._tokenSource, quadContexts: this._quadContexts }) : undefined;

		return input && typeof input !== 'string' ? input : undefined;
	}

	/**
	 * Answer a request for the languages the workspace tags its literals with, those the schema
	 * allows and the document uses with the predicate of the statement first, where the request
	 * tells one. Without a store, the answer offers none.
	 * @param request The request.
	 */
	private async _answerWorkspaceLanguages(request: Extract<FormEditorWebviewMessage, { id: 'WorkspaceLanguagesRequest' }>): Promise<void> {
		const catalogue = _resolveIfRegistered<TermCatalogueService>(ServiceToken.TermCatalogueService);
		const languages = catalogue ? await catalogue.getWorkspaceLanguages(this._getTokenizedContext(), request.statement) : [];

		this._postMessage({ id: 'WorkspaceLanguagesResponse', requestId: request.requestId, languages: [...languages] });
	}

	/**
	 * Answer a request for what values a predicate takes for a resource, as a row for a new statement
	 * asks once its predicate is picked. Without a store or with a resource the document does not
	 * define, the answer tells what the predicate alone says.
	 * @param request The request.
	 */
	private _answerPredicateRange(request: Extract<FormEditorWebviewMessage, { id: 'PredicateRangeRequest' }>): void {
		const ranges = _resolveIfRegistered<PredicateRangeResolver>(ServiceToken.PredicateRangeResolver);
		const entry = this._index ? getEntry(this._index, request.subject) : undefined;
		const range = ranges?.resolve(request.predicate, entry ? this._typesOf(entry) : []);

		this._postMessage({ id: 'PredicateRangeResponse', requestId: request.requestId, range });
	}

	/**
	 * Tell the webview that an edit was not applied. A stale edit gets a fresh snapshot along
	 * with the rejection, so the form catches up with the document.
	 * What the host knows beyond the problem is logged, as it helps to tell why an edit failed.
	 * @param editId The identifier of the edit.
	 * @param outcome The rejection.
	 * @returns The outcome.
	 */
	private _rejectEdit(editId: string, outcome: Extract<EditOutcome, { ok: false }>): EditOutcome {
		const { problem, detail } = outcome;

		getLog().info(`Form editor edit rejected (${problem.kind}) in ${this._document.uri.toString()}${detail ? `: ${detail}` : ''}`);

		this._postMessage({ id: 'EditRejected', editId, problem, version: this._document.version });

		if (problem.kind === 'staleVersion') {
			this._publishSnapshot();
		}

		return outcome;
	}

	/**
	 * Show a position of the document in a text editor beside the form.
	 * @param line The line, zero based.
	 * @param character The character within the line, zero based.
	 */
	private async _revealInTextEditor(line: number, character: number): Promise<void> {
		await this._revealPosition(new vscode.Position(Math.max(0, line), Math.max(0, character)));
	}

	/**
	 * Show the usages of the resource written at a position in the references view, as the usage
	 * count over a definition in the text editor does: the references view finds them from the
	 * selection of the active text editor, so the position is shown in a text editor beside the form
	 * first.
	 * @param line The line of the position.
	 * @param character The character of the position.
	 */
	private async _showUsages(line: number, character: number): Promise<void> {
		await this._revealInTextEditor(line, character);
		await vscode.commands.executeCommand('references-view.findReferences', this._document.uri);
	}

	/**
	 * Show an offset of the document in a text editor beside the form, or its end. An offset of an
	 * earlier version of the document is not shown, as it may point elsewhere now.
	 * @param version The version of the document the offset is of.
	 * @param offset The offset, or `undefined` for the end of the document.
	 */
	private async _revealOffset(version: number, offset: number | undefined): Promise<void> {
		if (version !== this._document.version) {
			return;
		}

		await this._revealPosition(this._document.positionAt(offset ?? this._document.getText().length));
	}

	/**
	 * Show a position of the document in a text editor beside the form, the caret there.
	 * @param position The position.
	 */
	private async _revealPosition(position: vscode.Position): Promise<void> {
		await vscode.window.showTextDocument(this._document, {
			viewColumn: vscode.ViewColumn.Beside,
			selection: new vscode.Range(position, position)
		});
	}

	/**
	 * Get the document context when it can back a form.
	 * @returns The context, or `undefined` when the document has none or its syntax is not supported.
	 */
	private _getTokenizedContext(): TurtleDocument | undefined {
		const context = this._contextService.contexts[this._documentUri];

		if (!(context instanceof TurtleDocument)) {
			return undefined;
		}

		return SUPPORTED_SYNTAXES.has(context.syntax) ? context : undefined;
	}

	/**
	 * Name the places where the text does not parse, so the form can point at them.
	 * @param syntaxErrors The syntax errors of the text.
	 * @returns The problems, the first few of them.
	 */
	private _toProblems(syntaxErrors: readonly DocumentSyntaxError[]): DocumentProblem[] {
		return syntaxErrors.slice(0, MAX_PROBLEMS).map(error => {
			const position = this._document.positionAt(error.offset);

			return { message: error.message, line: position.line, character: position.character };
		});
	}

	/**
	 * Build a snapshot for a document that cannot be rendered.
	 * @param readOnly Why the document cannot be rendered.
	 * @returns The snapshot.
	 */
	private _buildEmptySnapshot(readOnly: ReadOnlyReason): DocumentSnapshot {
		return {
			version: this._document.version,
			revision: ++this._revision,
			uri: this._documentUri,
			fileName: this._document.uri.path.split('/').pop() ?? '',
			namespaces: [],
			resources: [],
			languageTags: {},
			labelPredicates: [],
			markdownPredicates: [],
			readOnly,
			problems: []
		};
	}

	/**
	 * Post a message to the webview.
	 * @param message The message.
	 */
	private _postMessage(message: FormEditorHostMessage): void {
		if (!this._disposed) {
			void this._panel.webview.postMessage(message);
		}
	}
}

/**
 * Find where the local part of an IRI is written in a document, so that Mentor's rename provider
 * renames the IRI there rather than its prefix: in a prefixed name where the resource has one,
 * else in an IRI reference, on the last character of the local part.
 * @param context The context of the document.
 * @param iri The IRI.
 * @param prefixed Whether the resource has a prefixed name.
 * @returns The position, or `undefined` when the document writes the IRI nowhere.
 */
function _renamePositionOf(context: TurtleDocument, iri: string, prefixed: boolean): vscode.Position | undefined {
	const wanted = prefixed ? RdfToken.PNAME_LN.name : RdfToken.IRIREF.name;
	const references = context.references.getRanges(iri).flatMap(range => {
		const token = getTokenAtPosition(context.tokens, range.start);

		return token ? [{ range, token }] : [];
	});
	const reference = references.find(candidate => candidate.token.tokenType.name === wanted) ?? references[0];

	if (!reference) {
		return undefined;
	}

	// The last character of the local part: before the closing bracket of an IRI reference.
	const image = reference.token.image;
	const offset = reference.token.tokenType.name === RdfToken.IRIREF.name ? image.length - 2 : image.length - 1;

	return new vscode.Position(reference.range.start.line, reference.range.start.character + offset);
}

/**
 * Tell what a rename renamed, and how many references it changed in how many files.
 * @param name The name of the resource before the rename.
 * @param renamed Its name after the rename.
 * @param edit The edit of the rename.
 * @returns The report.
 */
function _renameReport(name: string, renamed: string, edit: vscode.WorkspaceEdit): string {
	const entries = edit.entries();
	const references = entries.reduce((count, [, edits]) => count + edits.length, 0);
	const files = entries.length;

	return `Renamed ${name} to ${renamed}: ${references} ${references === 1 ? 'reference' : 'references'} updated${files > 1 ? ` in ${files} files` : ''}.`;
}

/**
 * The rename the label rule asks for along with an edit: the edit of the rename, or why the
 * resource keeps its IRI.
 */
interface LabelRename {
	/**
	 * The resource.
	 */
	resource: NamedNode;

	/**
	 * The IRI its label gives it.
	 */
	iri: string;

	/**
	 * The edit that renames the resource, built against the version the edit was built against.
	 */
	edit?: vscode.WorkspaceEdit;

	/**
	 * Why the resource keeps its IRI, for the status bar.
	 */
	kept?: string;
}

/**
 * Resolve a service of the container where it is registered, as the services over the store are
 * where Mentor has a store.
 * @param token The token of the service.
 * @returns The service, or `undefined` where it is not registered.
 */
function _resolveIfRegistered<T>(token: ServiceToken): T | undefined {
	return container.isRegistered(token) ? container.resolve<T>(token) : undefined;
}

/**
 * The modifier a click on a name goes to its definition with: Ctrl (⌘ on macOS), unless that adds
 * cursors in the text editors, as `editor.multiCursorModifier` set to `ctrlCmd` makes it, which
 * leaves Alt.
 * @returns The modifier.
 */
function _definitionModifier(): DefinitionModifier {
	return vscode.workspace.getConfiguration().get<string>(MULTI_CURSOR_MODIFIER_SETTING) === 'ctrlCmd' ? 'alt' : 'ctrlCmd';
}
