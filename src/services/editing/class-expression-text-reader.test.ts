import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import { RDFS } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { MANCHESTER_EX as EX, createManchesterFixture } from '@src/utilities/mocks/manchester-fixtures';
import { ClassExpressionTextReader } from './class-expression-text-reader';

const BODY = 'ex:Margherita rdfs:subClassOf ex:Pizza , [ owl:onProperty ex:hasTopping ; owl:someValuesFrom ex:Cheese ] .\n';

/**
 * The anchor of the restriction of `ex:Margherita` in the document of the tests.
 */
const RESTRICTION_ANCHOR = createManchesterFixture(BODY).text.lastIndexOf('[ owl:onProperty');

/**
 * Read the text of a value of the `rdfs:subClassOf` row of `ex:Margherita` in the document of the
 * tests.
 * @param text The text.
 * @param caret The caret.
 * @param anchor The anchor of the written value the text edits.
 * @returns What it reads as.
 */
function readValue(text: string, caret?: number, anchor?: number) {
	const fixture = createManchesterFixture(BODY);
	const reader = new ClassExpressionTextReader(fixture.service, fixture.context, fixture.index);

	return reader.read(text, RdfDataFactory.namedNode(`${EX}Margherita`), RDFS.subClassOf, 'class', caret, anchor);
}

describe('ClassExpressionTextReader', () => {
	it('refers to the value the text edits where the text keeps it, however it is written', () => {
		const values = readValue('\'has topping\'   some  Cheese', undefined, RESTRICTION_ANCHOR)!.values!;

		expect(values).toEqual([{ kind: 'existing', anchor: RESTRICTION_ANCHOR }]);
	});

	it('refers to no other value written under the predicate', () => {
		expect(readValue('\'has topping\' some Cheese')!.values!.map(value => value.kind)).toEqual(['node']);
		expect(readValue('Pizza', undefined, RESTRICTION_ANCHOR)!.values!.map(value => value.kind)).toEqual(['term']);
	});

	it('reads new expressions as new values, their blank nodes as nodes with their statements', () => {
		const values = readValue('\'has topping\' only (Cheese or Tomato)')!.values!;

		expect(values[0]).toMatchObject({
			kind: 'node',
			statements: [
				{ predicate: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type' },
				{ predicate: 'http://www.w3.org/2002/07/owl#onProperty', values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}hasTopping`) }] },
				{ predicate: 'http://www.w3.org/2002/07/owl#allValuesFrom', values: [{ kind: 'node' }] }
			]
		});
	});

	it('gives the text of each expression and its tokens', () => {
		const read = readValue('Pizza, \'has topping\' some Cheese');

		expect(read.expressions?.map(expression => expression.text)).toEqual(['Pizza', '\'has topping\' some Cheese']);
		expect(read.expressions?.[1].tokens.map(token => [token.range.start, token.range.end, token.kind])).toEqual([[0, 13, 'entity'], [14, 18, 'keyword'], [19, 25, 'entity']]);
	});

	it('gives no values for a text with problems, but its problems and tokens', () => {
		const read = readValue('Pizza and');

		expect(read.values).toBeUndefined();
		expect(read.problems.map(problem => problem.message)).toEqual(['Expected a class expression, found the end']);
		expect(read.tokens.map(token => token.kind)).toEqual(['entity', 'keyword']);
	});

	it('tells what may be written at the caret', () => {
		expect(readValue('\'has topping\' ', 14).completion?.keywords).toEqual(expect.arrayContaining(['some', 'only']));
	});
});
