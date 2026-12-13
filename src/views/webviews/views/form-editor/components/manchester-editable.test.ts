// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ManchesterTokenData } from '../form-editor-model';
import { getManchesterPieces } from '../state/manchester-expressions';
import { getEditableSelection, getEditableText, getPillRange, renderManchesterContent, setEditableSelection } from './manchester-editable';

const TEXT = "Pizza and ('has topping' some Cheese)";

const TOKENS: ManchesterTokenData[] = [
	{ range: { start: 0, end: 5 }, kind: 'entity', iri: 'urn:Pizza', iconName: 'mentor-rdf-class' },
	{ range: { start: 6, end: 9 }, kind: 'keyword' },
	{ range: { start: 10, end: 11 }, kind: 'punctuation' },
	{ range: { start: 11, end: 24 }, kind: 'entity', iri: 'urn:hasTopping', label: 'has topping' },
	{ range: { start: 25, end: 29 }, kind: 'keyword' },
	{ range: { start: 30, end: 36 }, kind: 'entity', iri: 'urn:Cheese' },
	{ range: { start: 36, end: 37 }, kind: 'punctuation' }
];

/**
 * Make the element of a field showing the text.
 * @returns The element.
 */
function createField(): HTMLElement {
	const root = document.createElement('div');

	document.body.replaceChildren(root);
	renderManchesterContent(root, TEXT, getManchesterPieces(TEXT, TOKENS));

	return root;
}

describe('renderManchesterContent', () => {
	it('shows the names as pills of their labels without glyphs, and the keywords highlighted', () => {
		const root = createField();
		const pills = Array.from(root.querySelectorAll('.manchester-pill'));

		expect(pills.map(pill => pill.textContent)).toEqual(['Pizza', 'has topping', 'Cheese']);
		expect(root.querySelector('vscode-icon')).toBeNull();
		expect(pills[2].classList.contains('is-new')).toBe(true);
		expect(pills[1].getAttribute('data-tooltip-iri')).toBe('urn:hasTopping');
		expect(Array.from(root.querySelectorAll('.manchester-keyword')).map(keyword => keyword.textContent)).toEqual(['and', 'some']);
	});
});

describe('getEditableText', () => {
	it('writes the pills as their names', () => {
		expect(getEditableText(createField())).toBe(TEXT);
	});

	it('sets a pill apart from a name typed right after it', () => {
		const root = createField();

		root.firstChild!.after(document.createTextNode('x'));

		expect(getEditableText(root).startsWith('Pizza x and')).toBe(true);
	});
});

describe('editable selection', () => {
	it('puts the caret back at an offset of the text, before or after a pill', () => {
		const root = createField();

		for (const offset of [0, 5, 7, 11, 24, 37]) {
			setEditableSelection(root, { anchor: offset, focus: offset });

			expect(getEditableSelection(root)).toEqual({ anchor: offset, focus: offset });
		}
	});

	it('keeps a selection across pills, an end within a pill moved after it', () => {
		const root = createField();

		setEditableSelection(root, { anchor: 30, focus: 0 });

		expect(getEditableSelection(root)).toEqual({ anchor: 30, focus: 0 });

		setEditableSelection(root, { anchor: 2, focus: 30 });

		expect(getEditableSelection(root)).toEqual({ anchor: 5, focus: 30 });
	});

	it('tells where a pill stands in the text', () => {
		const root = createField();

		expect(getPillRange(root, root.querySelectorAll('.manchester-pill')[1])).toEqual({ start: 11, end: 24 });
	});
});
