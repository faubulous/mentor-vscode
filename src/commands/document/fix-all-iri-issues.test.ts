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

import { fixAllIriIssues } from '@src/commands/document/fix-all-iri-issues';
import { ServiceToken } from '@src/services/tokens';

const documentUri = vscode.Uri.parse('file:///w/ontology.ttl');

const otherUri = vscode.Uri.parse('file:///w/other.ttl');

const PUMP = 'https://example.org/plant#Pump';

const VALVE = 'https://example.org/plant#Valve';

const NOTATION = { predicate: 'http://www.w3.org/2004/02/skos/core#notation', value: { termType: 'Literal', value: 'Q-1' } };

/**
 * Create an edit that inserts a text into a document.
 * @param uri The document.
 * @param line The line to insert at.
 * @param text The text.
 */
function createInsertEdit(uri: vscode.Uri, line: number, text: string): vscode.WorkspaceEdit {
	const edit = new vscode.WorkspaceEdit();

	edit.insert(uri, new vscode.Position(line, 0), text);

	return edit;
}

describe('fixAllIriIssues', () => {
	const document = { uri: documentUri };
	const context = { subjects: { first: (iri: string) => iri === PUMP ? { start: { line: 4, character: 0 }, end: { line: 4, character: 5 } } : { start: { line: 8, character: 0 }, end: { line: 8, character: 6 } } } };

	beforeEach(() => {
		services[ServiceToken.DocumentContextService] = { getDocumentContext: vi.fn(() => context) };
		services[ServiceToken.IriShapeService] = {
			planFixes: vi.fn(() => [
				{ subject: PUMP, newIri: 'https://example.org/plant#WaterPump', values: [] },
				{ subject: VALVE, values: [NOTATION] }
			])
		};
		services[ServiceToken.TurtlePropertyValueService] = { createSetValuesEdit: vi.fn(() => createInsertEdit(documentUri, 9, 'value')) };

		(vscode.workspace as any).openTextDocument = vi.fn(async () => document);
		(vscode.workspace as any).applyEdit = vi.fn(async () => true);
		(vscode.window as any).showInformationMessage = vi.fn();
		(vscode.commands as any).executeCommand = vi.fn(async () => createInsertEdit(otherUri, 0, 'renamed'));
	});

	it('writes the values and renames the IRIs of the planned fixes in one edit', async () => {
		await fixAllIriIssues.handler(documentUri, PUMP);

		const edit = (vscode.workspace.applyEdit as any).mock.calls[0][0] as vscode.WorkspaceEdit;

		expect(services[ServiceToken.IriShapeService].planFixes).toHaveBeenCalledWith(context, PUMP);
		expect(vscode.commands.executeCommand).toHaveBeenCalledWith('vscode.executeDocumentRenameProvider', documentUri, new vscode.Position(4, 4), 'WaterPump');
		expect(services[ServiceToken.TurtlePropertyValueService].createSetValuesEdit).toHaveBeenCalledWith(document, context, VALVE, [NOTATION]);
		expect(edit.get(otherUri).map(textEdit => textEdit.newText)).toEqual(['renamed']);
		expect(edit.get(documentUri).map(textEdit => textEdit.newText)).toEqual(['value']);
	});

	it('tells when there is nothing to fix', async () => {
		services[ServiceToken.IriShapeService].planFixes = vi.fn(() => []);

		await fixAllIriIssues.handler(documentUri);

		expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
		expect(vscode.window.showInformationMessage).toHaveBeenCalled();
	});
});
