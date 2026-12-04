import { describe, expect, it } from 'vitest';
import { RDF } from '@faubulous/mentor-rdf';
import { createSynthesisInput, EX } from '@src/utilities/mocks/edit-synthesis-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { EditRejectionError } from './edit-rejection';
import { StatementValueSerializer } from './statement-value-serializer';

/**
 * The document the tests copy from and paste into.
 */
const BODY = `ex:s ex:p ex:a, [\n    ex:q ex:b ; # the node\n    ex:r "x"@en\n], ( ex:c ex:d ) .\n`;

/**
 * Create the serializer of the test document.
 * @returns The serializer and the text of the document.
 */
function createSerializer(): { serializer: StatementValueSerializer; text: string } {
	const input = createSynthesisInput(BODY);

	return { serializer: new StatementValueSerializer(input), text: input.text };
}

describe('StatementValueSerializer', () => {
	it('copies written values as they are written, a blank node with its statements and comments, joined as an object list', () => {
		const { serializer, text } = createSerializer();

		const copied = serializer.serialize([
			{ kind: 'copy', anchor: text.indexOf('ex:a') },
			{ kind: 'copy', anchor: text.indexOf('[') },
			{ kind: 'copy', anchor: text.indexOf('ex:d') }
		]);

		expect(copied).toBe('ex:a, [\n    ex:q ex:b ; # the node\n    ex:r "x"@en\n], ex:d');
	});

	it('copies new terms as the document writes them', () => {
		const { serializer } = createSerializer();

		expect(serializer.serialize([{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}new`) }, { kind: 'term', term: RdfDataFactory.literal('7') }])).toBe('ex:new, "7"');
	});

	it('refuses to copy a value the document no longer writes', () => {
		const { serializer } = createSerializer();

		expect(() => serializer.serialize([{ kind: 'copy', anchor: 1 }])).toThrow(EditRejectionError);
	});

	it('reads pasted terms, nodes and lists as values, with the prefixes of the document', () => {
		const { serializer } = createSerializer();

		expect(serializer.deserialize('ex:a, [ ex:q ex:b, [ a ex:C ] ; ex:r "x"@en ], ( ex:c ( ) ), <http://other.org/z>')).toEqual([
			{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}a`) },
			{
				kind: 'node',
				statements: [
					{ predicate: `${EX}q`, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}b`) }, { kind: 'node', statements: [{ predicate: RDF.type, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}C`) }] }] }] },
					{ predicate: `${EX}r`, values: [{ kind: 'term', term: RdfDataFactory.literal('x', 'en') }] }
				]
			},
			{ kind: 'list', items: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}c`) }, { kind: 'list', items: [] }] },
			{ kind: 'term', term: RdfDataFactory.namedNode('http://other.org/z') }
		]);
	});

	it('reads no values from text that is no object list', () => {
		const { serializer } = createSerializer();

		expect(serializer.deserialize('just some words')).toBeUndefined();
		expect(serializer.deserialize('unknown:prefix')).toBeUndefined();
		expect(serializer.deserialize('ex:a ; ex:q ex:b')).toBeUndefined();
		expect(serializer.deserialize('ex:a . ex:b ex:c ex:d')).toBeUndefined();
		expect(serializer.deserialize('   ')).toBeUndefined();
	});
});
