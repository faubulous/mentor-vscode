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

import { addGeneratedValues } from '@src/commands/document/add-generated-values';
import { ServiceToken } from '@src/services/tokens';

const documentUri = vscode.Uri.parse('file:///w/ontology.ttl');

const PUMP = 'https://example.org/plant#Pump';

const VALVE = 'https://example.org/plant#Valve';

/**
 * A value of `skos:notation`.
 * @param text The notation.
 */
function notation(text: string) {
	return { predicate: 'http://www.w3.org/2004/02/skos/core#notation', value: { termType: 'Literal', value: text } };
}

describe('addGeneratedValues', () => {
	const document = { uri: documentUri };
	const context = {};

	beforeEach(() => {
		services[ServiceToken.DocumentContextService] = { getDocumentContext: vi.fn(() => context) };
		services[ServiceToken.IriShapeService] = { mintPendingValues: vi.fn(() => new Map([[PUMP, [notation('Q-1')]], [VALVE, [notation('Q-2')]]])) };
		services[ServiceToken.TurtlePropertyValueService] = {
			createSetValuesEdit: vi.fn((_document: unknown, _context: unknown, subject: string, values: { value: { value: string } }[]) => {
				const edit = new vscode.WorkspaceEdit();

				edit.insert(documentUri, new vscode.Position(subject === PUMP ? 4 : 6, 0), `${values[0].value.value}`);

				return edit;
			})
		};

		(vscode.workspace as any).openTextDocument = vi.fn(async () => document);
		(vscode.workspace as any).applyEdit = vi.fn(async () => true);
		(vscode.window as any).showErrorMessage = vi.fn();
		(vscode.window as any).showInformationMessage = vi.fn();
	});

	it('writes the minted values of all resources in one edit', async () => {
		await addGeneratedValues.handler(documentUri);

		const edit = (vscode.workspace.applyEdit as any).mock.calls[0][0] as vscode.WorkspaceEdit;

		expect(services[ServiceToken.IriShapeService].mintPendingValues).toHaveBeenCalledWith(context);
		expect(edit.get(documentUri).map(textEdit => textEdit.newText)).toEqual(['Q-1', 'Q-2']);
	});

	it('tells when there are no values to generate', async () => {
		services[ServiceToken.IriShapeService].mintPendingValues = vi.fn(() => new Map());

		await addGeneratedValues.handler(documentUri);

		expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
		expect(vscode.window.showInformationMessage).toHaveBeenCalled();
	});
});
