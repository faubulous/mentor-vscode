import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';

vi.mock('vscode', async () => await import('@src/utilities/mocks/vscode'));

import { makeDefaultPrefix } from '@src/commands/document/make-default-prefix';

const DOCUMENT_URI = vscode.Uri.parse('file:///test.ttl');
const POSITION = new vscode.Position(0, 7);

describe('makeDefaultPrefix', () => {
	beforeEach(() => {
		(vscode.workspace as any).applyEdit = vi.fn(async () => true);
		(vscode.window as any).showErrorMessage = vi.fn();
	});

	it('renames the prefix to the empty prefix through the rename provider and applies the edit', async () => {
		const edit = new vscode.WorkspaceEdit();

		edit.replace(DOCUMENT_URI, new vscode.Range(POSITION, new vscode.Position(0, 9)), '');
		(vscode.commands as any).executeCommand = vi.fn(async () => edit);

		await makeDefaultPrefix.handler(DOCUMENT_URI, POSITION);

		expect(vscode.commands.executeCommand).toHaveBeenCalledWith('vscode.executeDocumentRenameProvider', DOCUMENT_URI, POSITION, ':');
		expect(vscode.workspace.applyEdit).toHaveBeenCalledWith(edit);
	});

	it('shows the reason when the rename is refused', async () => {
		(vscode.commands as any).executeCommand = vi.fn(async () => {
			throw new Error("The prefix ':' is already declared for <http://example.org/other#>.");
		});

		await makeDefaultPrefix.handler(DOCUMENT_URI, POSITION);

		expect(vscode.window.showErrorMessage).toHaveBeenCalledWith("The prefix ':' is already declared for <http://example.org/other#>.");
		expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
	});
});
