import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import 'reflect-metadata';

import * as vscode from 'vscode';
import { container } from 'tsyringe';
import { ServiceToken } from '@src/services/tokens';
import { createMockWebviewPanel, registeredCommands } from '@src/utilities/mocks/vscode';
import { createMockDocumentContextService, createMockTextDocument } from '@src/utilities/mocks/factories';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { FormEditorProvider } from './form-editor-provider';
import { FormEditorSession } from './form-editor-session';
import { FORM_EDITOR_COMMANDS, FORM_EDITOR_FOCUSED_CONTEXT, getFormEditorCommandId } from './form-editor-command';
import { registerResourceCardService } from '@src/utilities/mocks/resource-card-fixtures';

const URI = 'file:///workspace/test.ttl';

/**
 * A resolved editor tab: its panel and the messages posted to it.
 */
interface OpenedEditor {
	panel: ReturnType<typeof createMockWebviewPanel>;
	posted: { id: string }[];
}

/**
 * Make a tab the active one, as VS Code does when the user focuses it.
 */
function activateTab(input: unknown): void {
	(vscode.window.tabGroups.activeTabGroup as { activeTab?: unknown }).activeTab = input === undefined ? undefined : { input };
}

/**
 * Create a provider registered with a bare extension context.
 */
function createProvider(): { provider: FormEditorProvider; subscriptions: vscode.Disposable[] } {
	const subscriptions: vscode.Disposable[] = [];
	const context = { subscriptions, extensionUri: vscode.Uri.parse('file:///extension') } as unknown as vscode.ExtensionContext;

	return { provider: new FormEditorProvider(context), subscriptions };
}

/**
 * Open a document in the provider, as VS Code does for a tab.
 */
async function open(provider: FormEditorProvider, uri = URI): Promise<OpenedEditor> {
	const panel = createMockWebviewPanel();
	const posted: { id: string }[] = [];

	panel.webview.postMessage = async (message: { id: string }) => {
		posted.push(message);

		return true;
	};

	await provider.resolveCustomTextEditor(createMockTextDocument('', { uri }), panel as unknown as vscode.WebviewPanel, { isCancellationRequested: false } as vscode.CancellationToken);

	return { panel, posted };
}

describe('FormEditorProvider', () => {
	beforeEach(() => {
		container.reset();
		container.registerInstance(ServiceToken.DocumentContextService, createMockDocumentContextService());
		registerResourceCardService();
		activateTab(undefined);
		vi.restoreAllMocks();
	});

	it('registers itself and its commands with VS Code and disposes with the extension', () => {
		const { subscriptions } = createProvider();

		expect(subscriptions).toHaveLength(2 + FORM_EDITOR_COMMANDS.length);
		expect(FORM_EDITOR_COMMANDS.every(command => registeredCommands.has(getFormEditorCommandId(command)))).toBe(true);
	});

	it('runs a command in the form that has the focus, else in the form of the active tab, and tells VS Code while a form has the focus', async () => {
		const setContext = vi.spyOn(vscode.commands, 'executeCommand');
		const { provider } = createProvider();
		const first = await open(provider);
		const second = await open(provider);
		const commandsOf = (editor: OpenedEditor) => editor.posted.filter(message => message.id === 'RunCommand');

		first.panel.active = false;
		(second.panel.webview as unknown as { __receive: (message: unknown) => void }).__receive({ id: 'FocusChanged', focused: true });
		await Promise.resolve();

		expect(setContext).toHaveBeenLastCalledWith('setContext', FORM_EDITOR_FOCUSED_CONTEXT, true);

		registeredCommands.get(getFormEditorCommandId('insertPropertyBelow'))!();

		expect(commandsOf(second)).toEqual([{ id: 'RunCommand', command: 'insertPropertyBelow' }]);
		expect(commandsOf(first)).toEqual([]);

		(second.panel.webview as unknown as { __receive: (message: unknown) => void }).__receive({ id: 'FocusChanged', focused: false });
		await Promise.resolve();
		first.panel.active = true;
		second.panel.active = false;
		registeredCommands.get(getFormEditorCommandId('remove'))!();

		expect(setContext).toHaveBeenLastCalledWith('setContext', FORM_EDITOR_FOCUSED_CONTEXT, false);
		expect(commandsOf(first)).toEqual([{ id: 'RunCommand', command: 'remove' }]);
	});

	it('tracks the documents open in a form editor', async () => {
		const { provider } = createProvider();
		const uri = vscode.Uri.parse(URI);

		expect(provider.isOpen(uri)).toBe(false);

		const { panel } = await open(provider);

		expect(provider.isOpen(uri)).toBe(true);

		panel.dispose();

		expect(provider.isOpen(uri)).toBe(false);
	});

	it('reveals and filters the definitions of the definition tree in every editor of the document while one is in front', async () => {
		const { provider } = createProvider();
		const first = await open(provider);
		const second = await open(provider);
		const other = await open(provider, 'file:///workspace/other.ttl');
		const iri = 'http://example.org/A';

		// The sessions describe the resource of the IRI only, as their documents decide.
		vi.spyOn(FormEditorSession.prototype, 'resourceNamed').mockImplementation(name => name === iri ? RdfDataFactory.namedNode(iri) : undefined);
		activateTab(new vscode.TabInputCustom(vscode.Uri.parse(URI), FormEditorProvider.viewType));

		expect(provider.revealDefinition(vscode.Uri.parse(URI), iri)).toBe(true);
		expect(provider.filterDefinitions(vscode.Uri.parse(URI), 'Classes', [iri, 'unknown'])).toBe(true);

		// The sessions post the snapshot of the document on their own; the requests follow it.
		const requestsOf = (editor: OpenedEditor) => editor.posted.filter(message => message.id !== 'DocumentSnapshot');

		for (const editor of [first, second]) {
			expect(requestsOf(editor)).toEqual([
				{ id: 'ScrollToResource', resource: RdfDataFactory.namedNode(iri) },
				{ id: 'FilterResources', label: 'Classes', resources: [RdfDataFactory.namedNode(iri)] }
			]);
		}

		expect(requestsOf(other)).toEqual([]);
	});

	it('declines a resource its documents do not describe, and any definition while no form editor of the document is in front', async () => {
		const { provider } = createProvider();
		const editor = await open(provider);

		vi.spyOn(FormEditorSession.prototype, 'resourceNamed').mockReturnValue(undefined);

		expect(provider.revealDefinition(vscode.Uri.parse(URI), 'b1')).toBe(false);

		activateTab(new vscode.TabInputCustom(vscode.Uri.parse(URI), FormEditorProvider.viewType));

		expect(provider.revealDefinition(vscode.Uri.parse(URI), 'b1')).toBe(false);

		activateTab(new vscode.TabInputText(vscode.Uri.parse(URI)));

		expect(provider.filterDefinitions(vscode.Uri.parse(URI), 'Classes', ['b1'])).toBe(false);
		expect(editor.posted.filter(message => message.id !== 'DocumentSnapshot')).toEqual([]);
	});

	it('is active while the active tab is a form editor of the document', () => {
		const { provider } = createProvider();
		const uri = vscode.Uri.parse(URI);

		expect(provider.isActive(uri)).toBe(false);

		activateTab(new vscode.TabInputCustom(uri, FormEditorProvider.viewType));

		expect(provider.isActive(uri)).toBe(true);
		expect(provider.isActive(vscode.Uri.parse('file:///workspace/other.ttl'))).toBe(false);

		activateTab(new vscode.TabInputText(uri));

		expect(provider.isActive(uri)).toBe(false);
	});

	it('does not open an editor for a tab closed before it resolved', async () => {
		const { provider } = createProvider();

		await provider.resolveCustomTextEditor(createMockTextDocument('', { uri: URI }), createMockWebviewPanel() as unknown as vscode.WebviewPanel, { isCancellationRequested: true } as vscode.CancellationToken);

		expect(provider.isOpen(vscode.Uri.parse(URI))).toBe(false);
	});
});
