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

import { writeGeneratedValue } from '@src/commands/document/write-generated-value';
import { ServiceToken } from '@src/services/tokens';

const documentUri = vscode.Uri.parse('file:///w/ontology.ttl');

const PUMP = 'https://example.org/plant#Pump';

const VALUE = { predicate: 'http://www.w3.org/2004/02/skos/core#notation', value: { termType: 'Literal', value: 'Q-0042' } };

describe('writeGeneratedValue', () => {
	const document = { uri: documentUri };
	const context = {};
	const edit = { size: 1 };

	beforeEach(() => {
		services[ServiceToken.DocumentContextService] = { getDocumentContext: vi.fn(() => context) };
		services[ServiceToken.TurtlePropertyValueService] = { createSetValuesEdit: vi.fn(() => edit) };

		(vscode.workspace as any).openTextDocument = vi.fn(async () => document);
		(vscode.workspace as any).applyEdit = vi.fn(async () => true);
		(vscode.window as any).showErrorMessage = vi.fn();
	});

	it('writes the value into the statement of the resource', async () => {
		await writeGeneratedValue.handler(documentUri, PUMP, VALUE as any);

		expect(services[ServiceToken.TurtlePropertyValueService].createSetValuesEdit).toHaveBeenCalledWith(document, context, PUMP, [VALUE]);
		expect(vscode.workspace.applyEdit).toHaveBeenCalledWith(edit);
	});

	it('changes nothing when the document does not describe the resource', async () => {
		services[ServiceToken.TurtlePropertyValueService].createSetValuesEdit = vi.fn(() => undefined);

		await writeGeneratedValue.handler(documentUri, PUMP, VALUE as any);

		expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
		expect(vscode.window.showErrorMessage).toHaveBeenCalled();
	});
});
