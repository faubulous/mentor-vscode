import { describe, expect, it } from 'vitest';
import type { ManchesterCompletion } from '@faubulous/mentor-rdf-parsers';
import { createTermOption } from '@src/utilities/mocks/term-search-fixtures';
import { getCompletionItems, getCompletionSearchText, getCompletionTargetType, getNameCompletion } from './manchester-completion-items';

/**
 * Make what may be written at the caret.
 * @param expects The kinds of entities expected.
 * @param keywords The keywords that fit.
 * @returns The completion.
 */
function completion(expects: ManchesterCompletion['expects'], keywords: string[] = []): ManchesterCompletion {
	return { range: { start: 0, end: 0 }, expects, keywords };
}

describe('getNameCompletion', () => {
	it('replaces the whole value at the caret, the words of a label included', () => {
		expect(getNameCompletion('ex:A, Oak tr', 12, 'class')).toEqual({ range: { start: 6, end: 12 }, expects: ['class'], keywords: [] });
		expect(getNameCompletion('ex:A, Oak tr', 2, 'class').range).toEqual({ start: 0, end: 4 });
	});

	it('writes a name at the caret where it stands in no value, and expects names of the type of the row', () => {
		expect(getNameCompletion('ex:A, ', 6, 'resource')).toEqual({ range: { start: 6, end: 6 }, expects: ['individual'], keywords: [] });
		expect(getNameCompletion('', 0, 'predicate').expects).toEqual(['objectProperty']);
	});
});

describe('getCompletionTargetType', () => {
	it('searches classes, datatypes, properties or individuals as the text expects them', () => {
		expect(getCompletionTargetType(completion(['class', 'objectProperty']))).toBe('class');
		expect(getCompletionTargetType(completion(['datatype']))).toBe('datatype');
		expect(getCompletionTargetType(completion(['dataProperty']))).toBe('predicate');
		expect(getCompletionTargetType(completion(['individual']))).toBe('resource');
		expect(getCompletionTargetType(completion([], ['some']))).toBeUndefined();
		expect(getCompletionTargetType(undefined)).toBeUndefined();
	});
});

describe('getCompletionSearchText', () => {
	it('searches a quoted or bracketed name by what is inside', () => {
		expect(getCompletionSearchText("'has top")).toBe('has top');
		expect(getCompletionSearchText('<urn:a>')).toBe('urn:a');
		expect(getCompletionSearchText('Piz')).toBe('Piz');
	});
});

describe('getCompletionItems', () => {
	const pizza = createTermOption('http://example.org/Pizza', 'Pizza', { manchesterName: 'Pizza' });
	const topping = createTermOption('http://example.org/hasTopping', 'has topping', { manchesterName: "'has topping'" });
	const unnamed = createTermOption('http://example.org/x', 'x');

	it('offers the keywords that start with what is typed, then the terms by their Manchester names', () => {
		const items = getCompletionItems(completion(['class'], ['some', 'only', 'Self']), 's', [pizza, topping, unnamed]);

		expect(items.map(item => [item.label, item.insert, item.keyword])).toEqual([
			['some', 'some', true],
			['Self', 'Self', true],
			['Pizza', 'Pizza', false],
			['has topping', "'has topping'", false],
			['x', '<http://example.org/x>', false]
		]);
	});

	it('offers no terms where no name fits, and nothing typed in full already', () => {
		expect(getCompletionItems(completion([], ['some', 'only']), 'some', [pizza]).map(item => item.insert)).toEqual([]);
	});
});
