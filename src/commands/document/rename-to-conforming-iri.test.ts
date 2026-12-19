import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';

vi.mock('vscode', async () => await import('@src/utilities/mocks/vscode'));

import { renameToConformingIri } from '@src/commands/document/rename-to-conforming-iri';

const documentUri = vscode.Uri.parse('file:///w/ontology.ttl');

const position = new vscode.Position(4, 0);

const PUMP = 'https://example.org/plant#Pump';

describe('renameToConformingIri', () => {
	beforeEach(() => {
		(vscode.window as any).showErrorMessage = vi.fn();
		(vscode.workspace as any).applyEdit = vi.fn(async () => true);
	});

	it('renames the local part through the rename provider and applies the edit', async () => {
		const edit = { size: 2 };

		(vscode.commands as any).executeCommand = vi.fn(async () => edit);

		await renameToConformingIri.handler(documentUri, position, PUMP, 'https://example.org/plant#WaterPump');

		expect(vscode.commands.executeCommand).toHaveBeenCalledWith('vscode.executeDocumentRenameProvider', documentUri, position, 'WaterPump');
		expect(vscode.workspace.applyEdit).toHaveBeenCalledWith(edit);
	});

	it('does not rename to an IRI in another namespace', async () => {
		(vscode.commands as any).executeCommand = vi.fn();

		await renameToConformingIri.handler(documentUri, position, PUMP, 'https://example.org/other#WaterPump');

		expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
		expect(vscode.window.showErrorMessage).toHaveBeenCalled();
	});

	it('reports a rename that gives no edit', async () => {
		(vscode.commands as any).executeCommand = vi.fn(async () => undefined);

		await renameToConformingIri.handler(documentUri, position, PUMP, 'https://example.org/plant#WaterPump');

		expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
		expect(vscode.window.showErrorMessage).toHaveBeenCalled();
	});
});
