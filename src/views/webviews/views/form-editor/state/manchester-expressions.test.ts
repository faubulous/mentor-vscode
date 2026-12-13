import { describe, expect, it } from 'vitest';
import type { ManchesterSyntaxToken } from '@faubulous/mentor-rdf-parsers';
import { getManchesterPieces, getManchesterSegments, getPillLabel, shiftTokens } from './manchester-expressions';

/**
 * Make a token of a text.
 * @param start The offset of its first character.
 * @param end The offset after its last character.
 * @param kind What the token is.
 * @param iri The IRI a name stands for.
 * @returns The token.
 */
function token(start: number, end: number, kind: ManchesterSyntaxToken['kind'], iri?: string): ManchesterSyntaxToken {
	return { range: { start, end }, kind, ...(iri ? { iri } : {}) };
}

describe('shiftTokens', () => {
	const tokens = [token(0, 1, 'entity'), token(2, 6, 'keyword'), token(7, 8, 'entity')];

	it('keeps the tokens before an edit and moves those after it', () => {
		expect(shiftTokens('p some C', 'p some XC', tokens)).toEqual([token(0, 1, 'entity'), token(2, 6, 'keyword'), token(8, 9, 'entity')]);
	});

	it('leaves out the tokens the edit touched', () => {
		expect(shiftTokens('p some C', 'p sme C', tokens)).toEqual([token(0, 1, 'entity'), token(6, 7, 'entity')]);
	});

	it('keeps the tokens of an unchanged text', () => {
		expect(shiftTokens('p some C', 'p some C', tokens)).toEqual(tokens);
	});
});

describe('getManchesterSegments', () => {
	it('splits the text by its tokens, with the text between them', () => {
		const segments = getManchesterSegments('p some C', [token(0, 1, 'entity', 'urn:p'), token(2, 6, 'keyword'), token(7, 8, 'entity')]);

		expect(segments.map(segment => [segment.text, segment.kind, segment.iri])).toEqual([
			['p', 'entity', 'urn:p'],
			[' ', undefined, undefined],
			['some', 'keyword', undefined],
			[' ', undefined, undefined],
			['C', 'entity', undefined]
		]);
	});

	it('marks the parts a problem is at, and the character before a problem at no text', () => {
		const segments = getManchesterSegments('p some', [token(0, 1, 'entity'), token(2, 6, 'keyword')], [{ range: { start: 6, end: 6 }, message: 'Expected a class' }]);

		expect(segments.filter(segment => segment.problem).map(segment => segment.text)).toEqual(['e']);
		expect(segments.map(segment => segment.text).join('')).toBe('p some');
	});
});

describe('getManchesterPieces', () => {
	const tokens = [token(0, 1, 'entity', 'urn:p'), token(2, 6, 'keyword'), token(7, 8, 'entity', 'urn:C'), token(9, 10, 'entity')];

	it('shows the names of resources as pills, a problem at a name on its pill', () => {
		const pieces = getManchesterPieces('p some C X', tokens, [{ range: { start: 7, end: 8 }, message: 'Wrong kind' }]);

		expect(pieces.map(piece => piece.kind === 'pill' ? ['pill', piece.start, piece.end, piece.problem] : ['text', piece.segment.text])).toEqual([
			['pill', 0, 1, undefined],
			['text', ' '],
			['text', 'some'],
			['text', ' '],
			['pill', 7, 8, 'Wrong kind'],
			['text', ' '],
			['text', 'X']
		]);
	});

	it('keeps the name being typed as text', () => {
		const pieces = getManchesterPieces('p some C X', tokens, [], 8);

		expect(pieces.filter(piece => piece.kind === 'pill').map(piece => piece.kind === 'pill' && piece.start)).toEqual([0]);
	});
});

describe('getPillLabel', () => {
	it('shows the label of the resource, else the name without its quotes', () => {
		expect(getPillLabel({ ...token(0, 3, 'entity'), label: 'Pizza' }, 'ex:Pizza')).toBe('Pizza');
		expect(getPillLabel(token(0, 3, 'entity'), "'has topping'")).toBe('has topping');
		expect(getPillLabel(token(0, 3, 'entity'), "'it\\'s'")).toBe("it's");
		expect(getPillLabel(token(0, 3, 'entity'), 'ex:Pizza')).toBe('ex:Pizza');
	});
});
