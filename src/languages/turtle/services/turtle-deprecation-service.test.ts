import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import * as vscode from 'vscode';
import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { TurtleDeprecationService } from '@src/languages/turtle/services/turtle-deprecation-service';
import { createMockTextDocument, createTurtleDocument } from '@src/utilities/mocks/factories';

const PLANT = 'https://example.org/plant#';

/**
 * The namespaces the prefix lookup knows, by prefix.
 */
const KNOWN_PREFIXES: Record<string, string> = {
	owl: 'http://www.w3.org/2002/07/owl#',
	dcterms: 'http://purl.org/dc/terms/'
};

/**
 * Deprecate a resource of a document in favour of another one and give the resulting text.
 * @param text The text of the document.
 * @param iri The IRI of the deprecated resource.
 * @param options The syntax of the document, and the prefixes the lookup resolves.
 * @returns The text after the edit and the prefixes the edit declares, or `undefined` when there
 * is no edit.
 */
async function deprecate(text: string, iri: string, options: { syntax?: RdfSyntax; knownPrefixes?: Record<string, string> } = {}) {
	const syntax = options.syntax ?? RdfSyntax.Turtle;
	const uri = syntax === RdfSyntax.TriG ? 'file:///w/plant.trig' : 'file:///w/plant.ttl';
	const document = createMockTextDocument(text, { uri });
	const context = createTurtleDocument(uri, syntax);
	const declared: string[] = [];

	context.parse(text);

	const prefixDefinitionService = {
		implementPrefixes: vi.fn(async (_document: vscode.TextDocument, prefixes: { prefix: string }[]) => {
			declared.push(...prefixes.map(definition => definition.prefix));

			return new vscode.WorkspaceEdit();
		})
	};
	const knownPrefixes = options.knownPrefixes ?? KNOWN_PREFIXES;
	const prefixLookupService = { getUriForPrefix: (_uri: string, prefix: string) => knownPrefixes[prefix] ?? '' };
	const service = new TurtleDeprecationService(prefixDefinitionService as any, prefixLookupService as any);
	const edit = await service.createDeprecationEdit(document, context, iri, `${PLANT}WaterPump`);

	return edit ? { text: applyEdit(document, edit), declared } : undefined;
}

/**
 * Apply the edits of a workspace edit to a document's text.
 * @param document The document.
 * @param edit The edit.
 * @returns The new text.
 */
function applyEdit(document: vscode.TextDocument, edit: vscode.WorkspaceEdit): string {
	const edits = [...edit.get(document.uri)].sort((a, b) => document.offsetAt(b.range.start) - document.offsetAt(a.range.start));
	let text = document.getText();

	for (const textEdit of edits) {
		text = text.slice(0, document.offsetAt(textEdit.range.start)) + textEdit.newText + text.slice(document.offsetAt(textEdit.range.end));
	}

	return text;
}

describe('TurtleDeprecationService', () => {
	it('states the deprecation after the description of the resource, with the declared prefixes', async () => {
		const result = await deprecate([
			`PREFIX : <${PLANT}>`,
			'PREFIX owl: <http://www.w3.org/2002/07/owl#>',
			'PREFIX dcterms: <http://purl.org/dc/terms/>',
			'',
			':Pump_Station a owl:Class ;',
			'    :part [ a :Valve ] .',
			'',
			':Valve a owl:Class .'
		].join('\n'), `${PLANT}Pump_Station`);

		expect(result?.declared).toEqual([]);
		expect(result?.text.split('\n').slice(4)).toEqual([
			':Pump_Station a owl:Class ;',
			'    :part [ a :Valve ] .',
			'',
			':Pump_Station owl:deprecated true ; dcterms:isReplacedBy :WaterPump .',
			'',
			':Valve a owl:Class .'
		]);
	});

	it('declares the usual prefixes the document lacks', async () => {
		const result = await deprecate(`PREFIX : <${PLANT}>\n\n:Pump_Station :label "pump station" .`, `${PLANT}Pump_Station`);

		expect(result?.declared).toEqual(['owl', 'dcterms']);
		expect(result?.text).toContain(':Pump_Station owl:deprecated true ; dcterms:isReplacedBy :WaterPump .');
	});

	it('writes full IRIs where the usual prefix is taken or unknown', async () => {
		const result = await deprecate(`PREFIX : <${PLANT}>\nPREFIX owl: <https://example.org/not-owl#>\n\n:Pump_Station :label "x" .`, `${PLANT}Pump_Station`, { knownPrefixes: {} });

		expect(result?.declared).toEqual([]);
		expect(result?.text).toContain(':Pump_Station <http://www.w3.org/2002/07/owl#deprecated> true ; <http://purl.org/dc/terms/isReplacedBy> :WaterPump .');
	});

	it('ends the statement before the deprecation in a graph that leaves out the last period', async () => {
		const result = await deprecate([
			`PREFIX : <${PLANT}>`,
			'PREFIX owl: <http://www.w3.org/2002/07/owl#>',
			'PREFIX dcterms: <http://purl.org/dc/terms/>',
			'',
			':graph {',
			'    :Valve a owl:Class .',
			'    :Pump_Station a owl:Class',
			'}'
		].join('\n'), `${PLANT}Pump_Station`, { syntax: RdfSyntax.TriG });

		expect(result?.text.split('\n').slice(4)).toEqual([
			':graph {',
			'    :Valve a owl:Class .',
			'    :Pump_Station a owl:Class .',
			'',
			'    :Pump_Station owl:deprecated true ; dcterms:isReplacedBy :WaterPump .',
			'}'
		]);
	});

	it('gives no edit for a resource the document does not describe', async () => {
		expect(await deprecate(`PREFIX : <${PLANT}>\n\n:Valve :part :Pump .`, `${PLANT}Pump`)).toBeUndefined();
	});
});
