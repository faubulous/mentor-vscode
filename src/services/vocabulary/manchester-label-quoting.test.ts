import { describe, expect, it } from 'vitest';
import type { ManchesterSyntaxToken } from '@faubulous/mentor-rdf-parsers';
import { ManchesterLabelQuoting, isShownUnquoted, unquoteLabels } from './manchester-label-quoting';

const QUOTING = new ManchesterLabelQuoting(['process', 'process boundary', 'has temporal part', 'temporal part of', 'part of (x)', 'R&D unit']);

/**
 * An entity token over a range of a text.
 * @param start Where it starts.
 * @param end Where it ends.
 * @returns The token.
 */
function entity(start: number, end: number): ManchesterSyntaxToken {
	return { kind: 'entity', range: { start, end }, iri: `http://example.org/${start}` };
}

describe('ManchesterLabelQuoting', () => {
	it('quotes the known labels of several words, the longest first, where a word starts and ends', () => {
		expect(QUOTING.quote('has temporal part only process boundary').text).toBe('\'has temporal part\' only \'process boundary\'');
		expect(QUOTING.quote('process, process boundary').text).toBe('process, \'process boundary\'');
		expect(QUOTING.quote('process boundaryless').text).toBe('process boundaryless');
		expect(QUOTING.quote('xhas temporal part').text).toBe('xhas temporal part');
	});

	it('leaves quoted names, literals and IRIs as they are', () => {
		expect(QUOTING.quote('\'process boundary\' or "process boundary" or <http://x/process boundary>').text).toBe('\'process boundary\' or "process boundary" or <http://x/process boundary>');
	});

	it('maps the offsets of the quoted text back to the shown text, and the shown offsets into it', () => {
		const quoted = QUOTING.quote('has temporal part only x');

		// The name runs from the opening to the closing quote, the keyword after it.
		expect(quoted.shownOffsetOf(0)).toBe(0);
		expect(quoted.shownOffsetOf(19)).toBe(17);
		expect(quoted.shownOffsetOf(20)).toBe(18);
		expect(quoted.shownOffsetOf(quoted.text.length)).toBe(24);
		// A caret in the label stands inside the quotes, one after the end of it outside.
		expect(quoted.quotedOffsetOf(0)).toBe(1);
		expect(quoted.quotedOffsetOf(4)).toBe(5);
		expect(quoted.quotedOffsetOf(17)).toBe(19);
		expect(quoted.quotedOffsetOf(24)).toBe(quoted.text.length);
	});

	it('keeps a caret before a quote the user typed before that quote', () => {
		expect(QUOTING.quote('\'a b\'').quotedOffsetOf(0)).toBe(0);
	});

	it('shows no label without quotes that holds a character ending a name or a value', () => {
		expect(isShownUnquoted('process boundary')).toBe(true);
		expect(isShownUnquoted('part of (x)')).toBe(false);
		expect(isShownUnquoted('a, b')).toBe(false);
		expect(isShownUnquoted('a  b')).toBe(false);
		expect(QUOTING.quote('part of (x)').text).toBe('part of (x)');
	});
});

describe('unquoteLabels', () => {
	it('drops the quotes of the labels of several words and moves the tokens after them', () => {
		const text = '\'has temporal part\' only \'process boundary\'';
		const shown = unquoteLabels(text, [entity(0, 19), { kind: 'keyword', range: { start: 20, end: 24 } }, entity(25, 43)]);

		expect(shown.text).toBe('has temporal part only process boundary');
		expect(shown.tokens.map(token => [token.range.start, token.range.end])).toEqual([[0, 17], [18, 22], [23, 39]]);
	});

	it('keeps the quotes of a name of one word, and of a label that would not read back without them', () => {
		const text = '\'some\' or \'part of (x)\'';

		expect(unquoteLabels(text, [entity(0, 6), entity(10, 23)]).text).toBe(text);
	});
});
