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

import { renameToConformingIri } from '@src/commands/document/rename-to-conforming-iri';
import { ServiceToken } from '@src/services/tokens';

const documentUri = vscode.Uri.parse('file:///w/ontology.ttl');

const position = new vscode.Position(4, 0);

const PUMP = 'https://example.org/plant#Pump';

describe('renameToConformingIri', () => {
	beforeEach(() => {
		services[ServiceToken.DocumentContextService] = { getDocumentContext: vi.fn(() => ({})) };
		services[ServiceToken.IriShapeService] = { getRenamedValues: vi.fn(() => []) };

		(vscode.window as any).showErrorMessage = vi.fn();
		(vscode.workspace as any).openTextDocument = vi.fn(async () => ({ uri: documentUri }));
		(vscode.workspace as any).applyEdit = vi.fn(async () => true);
	});

	it('renames the local part through the rename provider and applies the edit', async () => {
		const edit = { size: 2 };

		(vscode.commands as any).executeCommand = vi.fn(async () => edit);

		await renameToConformingIri.handler(documentUri, position, PUMP, 'https://example.org/plant#WaterPump');

		expect(vscode.commands.executeCommand).toHaveBeenCalledWith('vscode.executeDocumentRenameProvider', documentUri, position, 'WaterPump');
		expect(vscode.workspace.applyEdit).toHaveBeenCalledWith(edit);
	});

	it('gives the values that read the IRI the values of the new IRI in the same edit', async () => {
		const edit = new vscode.WorkspaceEdit();
		const values = [{ predicate: 'http://www.w3.org/2000/01/rdf-schema#seeAlso', value: { termType: 'NamedNode', value: 'https://example.org/docs/WaterPump' } }];
		const valuesEdit = new vscode.WorkspaceEdit();

		edit.insert(documentUri, new vscode.Position(4, 0), 'renamed');
		valuesEdit.insert(documentUri, new vscode.Position(6, 0), 'value');

		services[ServiceToken.IriShapeService].getRenamedValues = vi.fn(() => values);
		services[ServiceToken.TurtlePropertyValueService] = { createSetValuesEdit: vi.fn(() => valuesEdit) };
		(vscode.commands as any).executeCommand = vi.fn(async () => edit);

		await renameToConformingIri.handler(documentUri, position, PUMP, 'https://example.org/plant#WaterPump');

		expect(services[ServiceToken.IriShapeService].getRenamedValues).toHaveBeenCalledWith({}, PUMP, 'https://example.org/plant#WaterPump');
		expect(services[ServiceToken.TurtlePropertyValueService].createSetValuesEdit).toHaveBeenCalledWith({ uri: documentUri }, {}, PUMP, values);
		expect(edit.get(documentUri).map(textEdit => textEdit.newText)).toEqual(['renamed', 'value']);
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
