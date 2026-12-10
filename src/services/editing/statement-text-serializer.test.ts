import { describe, expect, it } from 'vitest';
import { createSynthesisInput, EX } from '@src/utilities/mocks/edit-synthesis-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { StatementTextSerializer } from './statement-text-serializer';

/**
 * The document the tests copy from.
 */
const BODY = `# about s\nex:s ex:p ex:a, [\n    ex:q ex:b\n] ;\n    ex:r "x"@en .\n\nex:t ex:p ex:s .\n\nex:s ex:r "y" .\n`;

/**
 * Create the serializer of the test document.
 * @returns The serializer and the text of the document.
 */
function createSerializer(): { serializer: StatementTextSerializer; text: string } {
	const input = createSynthesisInput(BODY);

	return { serializer: new StatementTextSerializer(input), text: input.text };
}

describe('StatementTextSerializer', () => {
	it('copies a resource as its blocks are written, with the comments above them, a blank line apart', () => {
		const { serializer } = createSerializer();

		expect(serializer.serializeResource(RdfDataFactory.namedNode(`${EX}s`))).toBe(`# about s\nex:s ex:p ex:a, [\n    ex:q ex:b\n] ;\n    ex:r "x"@en .\n\nex:s ex:r "y" .`);
		expect(serializer.serializeResource(RdfDataFactory.namedNode(`${EX}gone`))).toBeUndefined();
	});

	it('copies the values of a property as one statement, a blank node subject written as []', () => {
		const { serializer, text } = createSerializer();
		const values = [{ kind: 'copy' as const, anchor: text.indexOf('ex:a') }, { kind: 'copy' as const, anchor: text.indexOf('[') }];

		expect(serializer.serializeStatement(RdfDataFactory.namedNode(`${EX}s`), `${EX}p`, values)).toBe('ex:s ex:p ex:a, [\n    ex:q ex:b\n] .');
		expect(serializer.serializeStatement(RdfDataFactory.blankNode('n'), `${EX}q`, [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}b`) }])).toBe('[] ex:q ex:b .');
	});

	it('reads pasted Turtle as the properties of the first resource it describes, with the prefixes of the document', () => {
		const { serializer } = createSerializer();

		expect(serializer.deserializeProperties('ex:s ex:p ex:a, [ ex:q ex:b ] ; ex:r "x" .\nex:t ex:p ex:u .')).toEqual([
			{ predicate: `${EX}p`, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}a`) }, { kind: 'node', statements: [{ predicate: `${EX}q`, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}b`) }] }] }] },
			{ predicate: `${EX}r`, values: [{ kind: 'term', term: RdfDataFactory.literal('x') }] }
		]);
		expect(serializer.deserializeProperties('[] ex:q ex:b .')).toEqual([{ predicate: `${EX}q`, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}b`) }] }]);
		expect(serializer.deserializeProperties('not turtle')).toBeUndefined();
	});
});
