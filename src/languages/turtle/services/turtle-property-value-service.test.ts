import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import * as vscode from 'vscode';
import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { TurtlePropertyValueService } from '@src/languages/turtle/services/turtle-property-value-service';
import { PropertyValue } from '@src/services/validation/property-value';
import { createMockTextDocument, createTurtleDocument } from '@src/utilities/mocks/factories';
import { RdfDataFactory } from '@src/utilities/rdf';

const PLANT = 'https://example.org/plant#';

const SKOS_NOTATION = 'http://www.w3.org/2004/02/skos/core#notation';

const RDFS_SEE_ALSO = 'http://www.w3.org/2000/01/rdf-schema#seeAlso';

const PREFIXES = [
	`PREFIX : <${PLANT}>`,
	'PREFIX skos: <http://www.w3.org/2004/02/skos/core#>',
	''
];

/**
 * Give a resource of a document values and return the resulting text.
 * @param lines The lines of the document after its prefix declarations.
 * @param values The values to write.
 * @param options The syntax of the document and the resource, `:Pump` by default.
 * @returns The lines after the prefix declarations once the edit is applied, or `undefined` when
 * there is no edit.
 */
function setValues(lines: string[], values: PropertyValue[], options: { syntax?: RdfSyntax; subject?: string } = {}): string[] | undefined {
	const syntax = options.syntax ?? RdfSyntax.Turtle;
	const uri = syntax === RdfSyntax.TriG ? 'file:///w/plant.trig' : 'file:///w/plant.ttl';
	const text = [...PREFIXES, ...lines].join('\n');
	const document = createMockTextDocument(text, { uri });
	const context = createTurtleDocument(uri, syntax);

	context.parse(text);

	const edit = new TurtlePropertyValueService().createSetValuesEdit(document, context, options.subject ?? `${PLANT}Pump`, values);

	return edit ? applyEdit(document, edit).split('\n').slice(PREFIXES.length) : undefined;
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

/**
 * The value `"Q-0042"` of `skos:notation`.
 */
const NOTATION: PropertyValue = { predicate: SKOS_NOTATION, value: RdfDataFactory.literal('Q-0042') };

describe('TurtlePropertyValueService', () => {
	it('adds a property to the end of the statement, at the indentation of its properties', () => {
		const result = setValues([
			':Pump a :Equipment ;',
			'    skos:prefLabel "Pump"@en .'
		], [NOTATION]);

		expect(result).toEqual([
			':Pump a :Equipment ;',
			'    skos:prefLabel "Pump"@en ;',
			'    skos:notation "Q-0042" .'
		]);
	});

	it('adds properties one level below the subject when they are written on its line', () => {
		const result = setValues([':Pump a :Equipment .'], [NOTATION, { predicate: RDFS_SEE_ALSO, value: RdfDataFactory.namedNode(`${PLANT}PumpDocs`) }]);

		expect(result).toEqual([
			':Pump a :Equipment ;',
			'    skos:notation "Q-0042" ;',
			`    <${RDFS_SEE_ALSO}> :PumpDocs .`
		]);
	});

	it('adds a property after a statement that ends with a semicolon', () => {
		const result = setValues([
			':Pump a :Equipment ;',
			'.'
		], [NOTATION]);

		expect(result).toEqual([
			':Pump a :Equipment ;',
			'    skos:notation "Q-0042" ;',
			'.'
		]);
	});

	it('replaces all objects of a property the resource has', () => {
		const result = setValues([
			':Pump a :Equipment ;',
			'    skos:notation "Q-7", "Q-8" ;',
			'    skos:prefLabel "Pump"@en .'
		], [NOTATION]);

		expect(result).toEqual([
			':Pump a :Equipment ;',
			'    skos:notation "Q-0042" ;',
			'    skos:prefLabel "Pump"@en .'
		]);
	});

	it('leaves the properties of nested blank nodes alone', () => {
		const result = setValues([
			':Pump a :Equipment ;',
			'    :part [ skos:notation "P-1" ] .'
		], [NOTATION]);

		expect(result).toEqual([
			':Pump a :Equipment ;',
			'    :part [ skos:notation "P-1" ] ;',
			'    skos:notation "Q-0042" .'
		]);
	});

	it('writes typed literals with the datatype the document can abbreviate', () => {
		const result = setValues([':Pump a :Equipment .'], [{ predicate: `${PLANT}serial`, value: RdfDataFactory.literal('42', RdfDataFactory.namedNode('http://www.w3.org/2001/XMLSchema#integer')) }]);

		expect(result).toEqual([
			':Pump a :Equipment ;',
			'    :serial 42 .'
		]);
	});

	it('ends the property list in a graph that leaves out the last period', () => {
		const result = setValues([
			'GRAPH :plant {',
			'    :Valve a :Equipment .',
			'    :Pump a :Equipment',
			'}'
		], [NOTATION], { syntax: RdfSyntax.TriG });

		expect(result).toEqual([
			'GRAPH :plant {',
			'    :Valve a :Equipment .',
			'    :Pump a :Equipment ;',
			'        skos:notation "Q-0042"',
			'}'
		]);
	});

	it('gives no edit for a resource the document does not describe', () => {
		expect(setValues([':Pump a :Equipment .'], [NOTATION], { subject: `${PLANT}Valve` })).toBeUndefined();
	});
});
