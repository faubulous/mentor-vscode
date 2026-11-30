import * as vscode from 'vscode';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { EditOperation } from '@src/services/editing/edit-operation';
import { IDefinitionRevealTarget } from '@src/commands/definition-tree/reveal-definition.interface';
import { FormEditorSession } from './form-editor-session';
import { FORM_EDITOR_COMMANDS, FORM_EDITOR_FOCUSED_CONTEXT, FormEditorCommand, getFormEditorCommandId } from './form-editor-command';
import { reviveTerms } from '@src/utilities/rdf-terms';

/**
 * Provides the form based editor for RDF documents. The editor is a custom *text* editor: it
 * works on the ordinary text document, so saving, dirty state, hot exit and undo are handled by
 * VS Code, and every change stays a plain text edit.
 */
export class FormEditorProvider implements vscode.CustomTextEditorProvider, IDefinitionRevealTarget, vscode.Disposable {
	/**
	 * The view type contributed in the manifest.
	 */
	static readonly viewType = 'mentor.formEditor';

	private readonly _sessions = new Map<string, Set<FormEditorSession>>();

	/**
	 * Create the provider and register it with VS Code.
	 * @param _context The extension context.
	 */
	constructor(private readonly _context: vscode.ExtensionContext) {
		_context.subscriptions.push(
			vscode.window.registerCustomEditorProvider(FormEditorProvider.viewType, this, {
				// Keeps the scroll position and expanded resources alive while the tab is hidden.
				webviewOptions: { retainContextWhenHidden: true, enableFindWidget: false },
				supportsMultipleEditorsPerDocument: true
			}),
			...FORM_EDITOR_COMMANDS.map(command => vscode.commands.registerCommand(getFormEditorCommandId(command), () => this._runCommand(command))),
			this
		);

		if (typeof process !== 'undefined' && process.env.MENTOR_E2E === '1') {
			this._registerTestHooks();
		}
	}

	/**
	 * Serve a tab VS Code opened the editor in.
	 * @param document The document shown in the tab.
	 * @param webviewPanel The panel of the tab.
	 * @param token Cancelled when the tab was closed before the editor resolved.
	 */
	async resolveCustomTextEditor(document: vscode.TextDocument, webviewPanel: vscode.WebviewPanel, token: vscode.CancellationToken): Promise<void> {
		if (token.isCancellationRequested) {
			return;
		}

		const key = document.uri.toString();
		const session = new FormEditorSession(this._context, document, webviewPanel);
		const sessions = this._sessions.get(key) ?? new Set<FormEditorSession>();

		sessions.add(session);
		this._sessions.set(key, sessions);
		session.onDidChangeFocus(() => this._updateFocusedContext());

		webviewPanel.onDidDispose(() => {
			session.dispose();
			sessions.delete(session);

			if (sessions.size === 0) {
				this._sessions.delete(key);
			}
		});

		await session.initialize();
	}

	/**
	 * Reveal a resource in every form editor of a document while one is in front, where the
	 * document describes the resource.
	 * @param documentUri The document.
	 * @param resource The IRI or blank node identifier the definition tree names the resource by.
	 * @returns Whether an editor revealed it.
	 */
	revealDefinition(documentUri: vscode.Uri, resource: string): boolean {
		if (!this.isActive(documentUri)) {
			return false;
		}

		let revealed = false;

		for (const session of this._sessionsOf(documentUri)) {
			const term = session.resourceNamed(resource);

			if (term) {
				session.revealResource(term);
				revealed = true;
			}
		}

		return revealed;
	}

	/**
	 * Narrow every form editor of a document, while one is in front, to the resources the
	 * definition tree lists under a node and the document describes.
	 * @param documentUri The document.
	 * @param label The label of the node.
	 * @param resources The IRIs or blank node identifiers of the resources listed under it.
	 * @returns Whether the editors were narrowed.
	 */
	filterDefinitions(documentUri: vscode.Uri, label: string, resources: readonly string[]): boolean {
		if (!this.isActive(documentUri)) {
			return false;
		}

		for (const session of this._sessionsOf(documentUri)) {
			session.filterResources(label, resources.flatMap(resource => session.resourceNamed(resource) ?? []));
		}

		return true;
	}

	/**
	 * Indicate whether the editor in front is a form editor showing a document, as it is while
	 * the definition tree has the focus after the editor had it.
	 * @param uri The document to check.
	 * @returns `true` when the active tab is a form editor of the document.
	 */
	isActive(uri: vscode.Uri): boolean {
		const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;

		return input instanceof vscode.TabInputCustom
			&& input.viewType === FormEditorProvider.viewType
			&& input.uri.toString() === uri.toString();
	}

	/**
	 * Indicate whether a document is currently open in a form editor.
	 * @param uri The document to check.
	 * @returns `true` if at least one form editor shows the document.
	 */
	isOpen(uri: vscode.Uri): boolean {
		return this._sessionsOf(uri).length > 0;
	}

	dispose(): void {
		for (const sessions of this._sessions.values()) {
			for (const session of sessions) {
				session.dispose();
			}
		}

		this._sessions.clear();
	}

	/**
	 * Run a command of the form editor in the form that has the focus, or, as the Command Palette
	 * takes the focus while it runs one, in the form of the active tab.
	 * @param command The command.
	 */
	private _runCommand(command: FormEditorCommand): void {
		(this._focusedSession() ?? this._allSessions().find(session => session.active))?.runCommand(command);
	}

	/**
	 * Tell VS Code whether a form has the focus, which the keys of the commands are scoped to, so
	 * that they reach no other part of the workbench.
	 */
	private _updateFocusedContext(): void {
		void vscode.commands.executeCommand('setContext', FORM_EDITOR_FOCUSED_CONTEXT, this._focusedSession() !== undefined);
	}

	/**
	 * The session whose form has the focus.
	 * @returns The session, or `undefined` while no form has it.
	 */
	private _focusedSession(): FormEditorSession | undefined {
		return this._allSessions().find(session => session.focused);
	}

	/**
	 * The sessions of every document.
	 * @returns The sessions.
	 */
	private _allSessions(): FormEditorSession[] {
		return Array.from(this._sessions.values()).flatMap(sessions => Array.from(sessions));
	}

	/**
	 * The sessions showing a document.
	 * @param uri The document.
	 * @returns The sessions.
	 */
	private _sessionsOf(uri: vscode.Uri): FormEditorSession[] {
		return Array.from(this._sessions.get(uri.toString()) ?? []);
	}

	/**
	 * Register the test-only hooks of the end-to-end suite, which reach what the VS Code API
	 * cannot: the snapshot a form editor shows, and the edits and renames its form would send.
	 */
	private _registerTestHooks(): void {
		this._context.subscriptions.push(
			vscode.commands.registerCommand('mentor.e2e.getFormEditorSnapshot', (documentUri: string) => {
				return this._sessionsOf(vscode.Uri.parse(documentUri))[0]?.snapshot;
			}),
			vscode.commands.registerCommand('mentor.e2e.applyFormEditorEdit', async (documentUri: string, operations: EditOperation[]) => {
				const session = this._sessionsOf(vscode.Uri.parse(documentUri))[0];
				const version = session?.snapshot?.version;

				if (!session || version === undefined) {
					throw new Error(`No form editor shows ${documentUri}.`);
				}

				return session.applyEdit(`e2e-${Date.now()}`, version, reviveTerms(operations));
			}),
			vscode.commands.registerCommand('mentor.e2e.renameFormEditorResource', async (documentUri: string, iri: string, renamed: string) => {
				const session = this._sessionsOf(vscode.Uri.parse(documentUri))[0];

				if (!session) {
					throw new Error(`No form editor shows ${documentUri}.`);
				}

				await session.renameResource(RdfDataFactory.namedNode(iri), renamed);
			})
		);
	}
}
