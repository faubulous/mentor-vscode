import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';

vi.mock('vscode', async () => await import('@src/utilities/mocks/vscode'));

const services = vi.hoisted(() => ({} as Record<string, any>));

vi.mock('tsyringe', () => ({
	container: { resolve: vi.fn((token: string) => services[token]) },
	injectable: () => (target: any) => target,
	inject: () => () => { },
	singleton: () => (target: any) => target,
}));

import { deprecateAndReplaceIri } from '@src/commands/document/deprecate-and-replace-iri';
import { ServiceToken } from '@src/services/tokens';

const documentUri = vscode.Uri.parse('file:///w/ontology.ttl');

const otherUri = vscode.Uri.parse('file:///w/other.ttl');

const position = new vscode.Position(4, 0);

const PUMP = 'https://example.org/plant#Pump';

const WATER_PUMP = 'https://example.org/plant#WaterPump';

/**
 * Create an edit that inserts a text at the start of a document.
 * @param uri The document.
 * @param text The text.
 * @returns The edit.
 */
function createInsertEdit(uri: vscode.Uri, text: string): vscode.WorkspaceEdit {
	const edit = new vscode.WorkspaceEdit();

	edit.insert(uri, new vscode.Position(0, 0), text);

	return edit;
}

describe('deprecateAndReplaceIri', () => {
	let deprecation: vscode.WorkspaceEdit | undefined;

	beforeEach(() => {
		deprecation = createInsertEdit(documentUri, 'deprecated');

		services[ServiceToken.DocumentContextService] = { getDocumentContext: vi.fn(() => ({})) };
		services[ServiceToken.TurtleDeprecationService] = { createDeprecationEdit: vi.fn(async () => deprecation) };
		services[ServiceToken.IriShapeService] = { getRenamedValues: vi.fn(() => []) };

		(vscode.workspace as any).openTextDocument = vi.fn(async () => ({ uri: documentUri }));
		(vscode.workspace as any).applyEdit = vi.fn(async () => true);
		(vscode.window as any).showErrorMessage = vi.fn();
		(vscode.commands as any).executeCommand = vi.fn(async () => createInsertEdit(otherUri, 'renamed'));
	});

	it('renames the resource and states its deprecation in one edit', async () => {
		await deprecateAndReplaceIri.handler(documentUri, position, PUMP, WATER_PUMP);

		const edit = (vscode.workspace.applyEdit as any).mock.calls[0][0] as vscode.WorkspaceEdit;

		expect(vscode.commands.executeCommand).toHaveBeenCalledWith('vscode.executeDocumentRenameProvider', documentUri, position, 'WaterPump');
		expect(services[ServiceToken.TurtleDeprecationService].createDeprecationEdit).toHaveBeenCalledWith({ uri: documentUri }, {}, PUMP, WATER_PUMP);
		expect(edit.get(otherUri).map(textEdit => textEdit.newText)).toEqual(['renamed']);
		expect(edit.get(documentUri).map(textEdit => textEdit.newText)).toEqual(['deprecated']);
	});

	it('changes nothing when the document does not describe the resource', async () => {
		deprecation = undefined;

		await deprecateAndReplaceIri.handler(documentUri, position, PUMP, WATER_PUMP);

		expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
		expect(vscode.window.showErrorMessage).toHaveBeenCalled();
	});

	it('changes nothing when the resource cannot be renamed', async () => {
		await deprecateAndReplaceIri.handler(documentUri, position, PUMP, 'https://example.org/other#WaterPump');

		expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
		expect(vscode.window.showErrorMessage).toHaveBeenCalled();
	});
});
