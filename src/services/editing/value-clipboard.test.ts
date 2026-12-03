import { describe, expect, it } from 'vitest';
import { RDF } from '@faubulous/mentor-rdf';
import { createSynthesisInput, EX } from '@src/utilities/mocks/edit-synthesis-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { EditRejectionError } from './edit-rejection';
import { ValueClipboard } from './value-clipboard';

/**
 * The document the tests copy from and paste into.
 */
const BODY = `ex:s ex:p ex:a, [\n    ex:q ex:b ; # the node\n    ex:r "x"@en\n], ( ex:c ex:d ) .\n`;

/**
 * Create the clipboard of the test document.
 * @returns The clipboard and the text of the document.
 */
function createClipboard(): { clipboard: ValueClipboard; text: string } {
	const input = createSynthesisInput(BODY);

	return { clipboard: new ValueClipboard(input), text: input.text };
}

describe('ValueClipboard', () => {
	it('copies written values as they are written, a blank node with its statements and comments, joined as an object list', () => {
		const { clipboard, text } = createClipboard();

		const copied = clipboard.writeValues([
			{ kind: 'copy', anchor: text.indexOf('ex:a') },
			{ kind: 'copy', anchor: text.indexOf('[') },
			{ kind: 'copy', anchor: text.indexOf('ex:d') }
		]);

		expect(copied).toBe('ex:a, [\n    ex:q ex:b ; # the node\n    ex:r "x"@en\n], ex:d');
	});

	it('copies new terms as the document writes them', () => {
		const { clipboard } = createClipboard();

		expect(clipboard.writeValues([{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}new`) }, { kind: 'term', term: RdfDataFactory.literal('7') }])).toBe('ex:new, "7"');
	});

	it('refuses to copy a value the document no longer writes', () => {
		const { clipboard } = createClipboard();

		expect(() => clipboard.writeValues([{ kind: 'copy', anchor: 1 }])).toThrow(EditRejectionError);
	});

	it('reads pasted terms, nodes and lists as values, with the prefixes of the document', () => {
		const { clipboard } = createClipboard();

		expect(clipboard.readValues('ex:a, [ ex:q ex:b, [ a ex:C ] ; ex:r "x"@en ], ( ex:c ( ) ), <http://other.org/z>')).toEqual([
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
		const { clipboard } = createClipboard();

		expect(clipboard.readValues('just some words')).toBeUndefined();
		expect(clipboard.readValues('unknown:prefix')).toBeUndefined();
		expect(clipboard.readValues('ex:a ; ex:q ex:b')).toBeUndefined();
		expect(clipboard.readValues('ex:a . ex:b ex:c ex:d')).toBeUndefined();
		expect(clipboard.readValues('   ')).toBeUndefined();
	});
});
