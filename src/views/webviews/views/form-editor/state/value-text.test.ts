import { describe, expect, it } from 'vitest';
import { ManchesterExpressionData, ManchesterTokenData } from '../form-editor-model';
import { getAppliedValueTextCaret, getBoundNames, getInferredTextContent, getValueTextContent, isQuotedValueTextAt, isValueTextSeparatorAt, joinValueText, layOutValueText, splitValueText } from './value-text';

/**
 * The text of a value that is a single name.
 * @param name The name.
 * @returns The text and its token.
 */
function name(name: string): ManchesterExpressionData {
	return { text: name, tokens: [{ kind: 'entity', range: { start: 0, end: name.length }, iri: `http://example.org/${name}` }] };
}

/**
 * The text of a value that is an expression of a property, a keyword and a class.
 * @returns The text and its tokens.
 */
function restriction(): ManchesterExpressionData {
	const tokens: ManchesterTokenData[] = [
		{ kind: 'entity', range: { start: 0, end: 16 }, iri: 'http://example.org/temporalPartOf' },
		{ kind: 'keyword', range: { start: 17, end: 21 } },
		{ kind: 'entity', range: { start: 22, end: 29 }, iri: 'http://example.org/process' }
	];

	return { text: 'temporal part of only process', tokens };
}

describe('getValueTextContent', () => {
	it('puts values that are single names on one line, separated by a comma and a space', () => {
		const content = getValueTextContent([name('TransitiveProperty'), name('ObjectProperty')]);

		expect(content).toMatchObject({ text: 'TransitiveProperty, ObjectProperty', rows: false });
		expect(content.tokens.map(token => [token.kind, token.range.start, token.range.end])).toEqual([['entity', 0, 18], ['punctuation', 18, 19], ['entity', 20, 34]]);
	});

	it('puts each value on a line of its own once one is an expression, each line but the last ending with a comma', () => {
		const content = getValueTextContent([restriction(), name('occurrent')]);

		expect(content).toMatchObject({ text: 'temporal part of only process,\noccurrent', rows: true });
		expect(content.tokens[content.tokens.length - 1].range).toEqual({ start: 31, end: 40 });
	});

	it('is empty for no values', () => {
		expect(getValueTextContent([])).toEqual({ text: '', tokens: [], rows: false });
	});
});

describe('splitValueText', () => {
	it('splits at commas and line ends outside brackets, collapses white space and drops empty values', () => {
		expect(splitValueText('A,  B\nC , ,\n  has part  some (D or E),')).toEqual(['A', 'B', 'C', 'has part some (D or E)']);
	});

	it('keeps commas in brackets, quotes and IRIs inside their value', () => {
		expect(splitValueText('{a, b}, \'x, y\', <http://x/a,b>, "1, 2"')).toEqual(['{a, b}', '\'x, y\'', '<http://x/a,b>', '"1, 2"']);
	});
});

describe('layOutValueText', () => {
	it('lays out values read on one line in rows where a keyword or a bracket stands in one, at the same offsets', () => {
		const values = ['A', 'B some C'];
		const tokens: ManchesterTokenData[] = [
			{ kind: 'entity', range: { start: 0, end: 1 } },
			{ kind: 'punctuation', range: { start: 1, end: 2 } },
			{ kind: 'entity', range: { start: 3, end: 4 } },
			{ kind: 'keyword', range: { start: 5, end: 9 } },
			{ kind: 'entity', range: { start: 10, end: 11 } }
		];

		expect(joinValueText(values)).toBe('A, B some C');
		expect(layOutValueText(values, tokens)).toMatchObject({ text: 'A,\nB some C', rows: true });
		expect(layOutValueText(['A', 'B'], tokens.slice(0, 3))).toMatchObject({ text: 'A, B', rows: false });
	});
});

describe('getBoundNames', () => {
	it('tells the resource of each name shown and inserted, and none for a name that stands for two', () => {
		const shown = getValueTextContent([name('Twin'), name('Pizza')]);
		const bound = getBoundNames(shown, { Cheese: 'http://example.org/Cheese', Pizza: 'http://other.org/Pizza' });

		expect({ ...bound }).toEqual({ Twin: 'http://example.org/Twin', Cheese: 'http://example.org/Cheese' });
		expect(bound['constructor']).toBeUndefined();
	});
});

describe('getAppliedValueTextCaret', () => {
	it('keeps the caret in its value, as many characters into it, white space collapsed', () => {
		expect(getAppliedValueTextCaret('A ,  Bee', 7)).toBe(5);
		expect(getAppliedValueTextCaret('A,\nhas  part some B', 9)).toBe(8);
		expect(getAppliedValueTextCaret('A, (B, C)', 7)).toBe(7);
	});

	it('puts a caret in an empty value at the end of the value before it, or at the start', () => {
		expect(getAppliedValueTextCaret('A, , B', 3)).toBe(1);
		expect(getAppliedValueTextCaret(' , B', 0)).toBe(0);
		expect(getAppliedValueTextCaret('A, B, ', 6)).toBe(4);
	});
});

describe('getInferredTextContent', () => {
	const name = (text: string) => ({ text, tokens: [{ kind: 'entity' as const, range: { start: 0, end: text.length }, iri: `urn:${text}` }] });
	const expression = { text: 'p some C', tokens: [{ kind: 'keyword' as const, range: { start: 2, end: 6 } }] };

	it('lets inferred values follow a text of one line that holds a value', () => {
		expect(getInferredTextContent({ text: 'A', tokens: [], rows: false }, [name('B'), name('C')])?.text).toBe('B, C');
	});

	it('puts them on a line of their own after a text in rows, an empty text, or where one of them is an expression', () => {
		expect(getInferredTextContent({ text: 'A,\nB', tokens: [], rows: true }, [name('C')])).toBeUndefined();
		expect(getInferredTextContent({ text: '', tokens: [], rows: false }, [name('C')])).toBeUndefined();
		expect(getInferredTextContent({ text: 'A', tokens: [], rows: false }, [expression])).toBeUndefined();
		expect(getInferredTextContent({ text: 'A', tokens: [], rows: false }, [])).toBeUndefined();
	});
});

describe('isValueTextSeparatorAt', () => {
	it('tells a comma between values from one inside brackets, quotes or an IRI', () => {
		expect(isValueTextSeparatorAt('ex:A, ex:B', 4)).toBe(true);
		expect(isValueTextSeparatorAt('ex:A, ex:B', 3)).toBe(false);
		expect(isValueTextSeparatorAt('{ex:a, ex:b}', 6)).toBe(false);
		expect(isValueTextSeparatorAt("'a, b'", 2)).toBe(false);
		expect(isValueTextSeparatorAt('<http://x/a,b>', 11)).toBe(false);
	});
});

describe('isQuotedValueTextAt', () => {
	it('tells an offset inside a quoted name, a string or an IRI, closed or still being typed', () => {
		expect(isQuotedValueTextAt("'has part' some A", 4)).toBe(true);
		expect(isQuotedValueTextAt("'has part' some A", 10)).toBe(false);
		expect(isQuotedValueTextAt('A, <http://example.org/a', 24)).toBe(true);
		expect(isQuotedValueTextAt('A, <http://example.org/a>', 25)).toBe(false);
		expect(isQuotedValueTextAt('"a, b', 5)).toBe(true);
		expect(isQuotedValueTextAt('A, B', 4)).toBe(false);
	});
});
