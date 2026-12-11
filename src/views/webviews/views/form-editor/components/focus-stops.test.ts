// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { FocusStop, VALUE_BOX_FOCUS_EVENT, collectFocusStops, leaveNestedCard, moveFocusAcrossRow, moveFocusInReadingOrder } from './focus-stops';

/**
 * A row with a predicate field and, among its values, the given markup.
 */
function row(id: string, values: string): string {
	return `<div class="statement-line"><div class="statement-cells"><span class="statement-predicate"><span class="combobox"><input id="${id}-predicate" class="input-field"></span></span><span class="statement-values">${values}</span></div></div>`;
}

/**
 * A box of values: pills and the blocks given, by their place, its caret and the gaps it stops at.
 */
function box(id: string, items: string[], stopGaps: string, caret = items.length): string {
	const values = items.map((item, position) => item === 'pill' ? `<span data-value-index="${position}">pill</span>` : `<span class="resource-values-block" data-position="${position}">${item}</span>`).join('');

	return `<span id="${id}" class="resource-values" data-caret="${caret}" data-count="${items.length}" data-stop-gaps="${stopGaps}">${values}<span class="combobox"><input id="${id}-input" class="input-field"></span></span>`;
}

/**
 * A nested card of one row of a literal, ended by its Add property row.
 */
function nestedCard(id: string): string {
	return `<div id="${id}" class="resource-card is-nested"><div class="statement-list">${row(id, `<textarea id="${id}-literal" class="literal-field-input"></textarea>`)}${addRow(`${id}-add`)}</div></div>`;
}

/**
 * An Add property row.
 */
function addRow(id: string): string {
	return `<div class="add-property-row"><span class="statement-predicate"><span class="combobox"><input id="${id}" class="input-field"></span></span></div>`;
}

/**
 * Render a list into the document.
 */
function render(markup: string): HTMLElement {
	document.body.innerHTML = `<div class="statement-list">${markup}</div>`;

	return document.body.firstElementChild as HTMLElement;
}

/**
 * The stops told by the id of their element, a gap of a box by `@`, one that is no stop in brackets.
 */
function namesOf(stops: readonly FocusStop[]): string[] {
	return stops.map(stop => {
		const name = stop.gap === undefined ? `${stop.element.id} ${stop.column}` : `${stop.element.id}@${stop.gap}`;

		return stop.isStop ? name : `(${name})`;
	});
}

/**
 * Where the focus went: the element with it, or the gap a box was handed.
 */
function trackBoxes(): string[] {
	const handed: string[] = [];

	document.querySelectorAll<HTMLElement>('.resource-values').forEach(element => {
		element.addEventListener(VALUE_BOX_FOCUS_EVENT, event => handed.push(`${element.id}@${(event as CustomEvent<number>).detail}`));
	});

	return handed;
}

afterEach(() => {
	document.body.innerHTML = '';
});

describe('collectFocusStops', () => {
	it('reads the gaps of a box with the rows of its nested cards between them, stopping at the end of each line of pills before a card and at the end of the box', () => {
		const list = render(row('a', box('values', ['pill', nestedCard('first'), 'pill', nestedCard('second')], '1 3 4')) + addRow('add'));

		expect(namesOf(collectFocusStops(list))).toEqual([
			'a-predicate predicate',
			'(values@0)',
			'values@1',
			'first-predicate predicate', 'first-literal value', 'first-add both',
			'(values@2)',
			'values@3',
			'second-predicate predicate', 'second-literal value', 'second-add both',
			'values@4',
			'add both'
		]);
	});

	it('leaves out hidden parts and the input shown only on intent after literals', () => {
		const list = render(row('a', `<textarea id="text" class="literal-field-input"></textarea><span class="statement-value is-on-intent">${box('values', [], '0')}</span>`) + `<div hidden>${addRow('add')}</div>`);

		expect(namesOf(collectFocusStops(list))).toEqual(['a-predicate predicate', 'text value']);
	});
});

describe('moveFocusInReadingOrder', () => {
	it('goes into a card that starts a box, then to the end of the box, and back the same way', () => {
		const list = render(row('a', '<textarea id="text" class="literal-field-input"></textarea>') + row('b', box('values', [nestedCard('card')], '1')));
		const handed = trackBoxes();

		document.getElementById('text')!.focus();
		moveFocusInReadingOrder(list, document.activeElement!, 1);

		expect(document.activeElement?.id).toBe('card-literal');

		moveFocusInReadingOrder(list, document.activeElement!, 1);

		expect(document.activeElement?.id).toBe('card-add');

		moveFocusInReadingOrder(list, document.activeElement!, 1);

		expect(handed).toEqual(['values@1']);

		document.getElementById('card-literal')!.focus();
		moveFocusInReadingOrder(list, document.activeElement!, -1);

		expect(document.activeElement?.id).toBe('text');
	});

	it('leaves a line of values from a caret inside it, past the end of the line, going down, and goes to the stop before it going up', () => {
		const list = render(row('a', '<textarea id="a-text" class="literal-field-input"></textarea>') + row('b', box('values', ['pill', 'pill'], '2', 0)) + row('c', '<textarea id="c-text" class="literal-field-input"></textarea>'));
		const handed = trackBoxes();

		document.getElementById('values-input')!.focus();
		moveFocusInReadingOrder(list, document.activeElement!, 1);

		expect(document.activeElement?.id).toBe('c-text');

		document.getElementById('values-input')!.focus();
		moveFocusInReadingOrder(list, document.activeElement!, -1);

		expect(document.activeElement?.id).toBe('a-text');
		expect(handed).toEqual([]);
	});

	it('keeps to the column it moves in, and goes on in it past a stop of both columns', () => {
		const list = render(row('a', '<textarea id="a-text" class="literal-field-input"></textarea>') + '<div id="comment" class="comment-body" tabindex="0"></div>' + row('b', '<textarea id="b-text" class="literal-field-input"></textarea>'));

		document.getElementById('a-predicate')!.focus();
		moveFocusInReadingOrder(list, document.activeElement!, 1);

		expect(document.activeElement?.id).toBe('comment');

		moveFocusInReadingOrder(list, document.activeElement!, 1);

		expect(document.activeElement?.id).toBe('b-predicate');

		document.getElementById('a-text')!.focus();
		moveFocusInReadingOrder(list, document.activeElement!, 1);
		moveFocusInReadingOrder(list, document.activeElement!, 1);

		expect(document.activeElement?.id).toBe('b-text');
		expect(moveFocusInReadingOrder(list, document.activeElement!, 1)).toBe(false);
	});

	it('goes on from the caret of a box at a gap that is no stop past the end of its line, into the nested card after it', () => {
		const list = render(row('a', box('values', ['pill', 'pill', nestedCard('card')], '2 3', 0)));
		const handed = trackBoxes();

		document.getElementById('values-input')!.focus();
		moveFocusInReadingOrder(list, document.activeElement!, 1);

		expect(document.activeElement?.id).toBe('card-literal');
		expect(handed).toEqual([]);
	});
});

describe('leaveNestedCard', () => {
	it('goes to the stop of the column after or before the nested card the focus is in, and does nothing outside of one', () => {
		const list = render(row('a', box('values', ['pill', nestedCard('card')], '1 2')));
		const handed = trackBoxes();

		document.getElementById('card-literal')!.focus();

		expect(leaveNestedCard(list, document.activeElement!, 1)).toBe(true);
		expect(leaveNestedCard(list, document.getElementById('card-literal')!, -1)).toBe(true);
		expect(handed).toEqual(['values@2', 'values@1']);
		expect(leaveNestedCard(list, document.getElementById('a-predicate')!, 1)).toBe(false);
	});
});

describe('moveFocusAcrossRow', () => {
	it('goes from the predicate to the caret before the first value of the row and back, and keeps the focus where it already is in that cell', () => {
		const list = render(row('a', box('values', ['pill', nestedCard('card')], '1 2')) + row('b', '<textarea id="b-text" class="literal-field-input"></textarea>'));
		const handed = trackBoxes();

		document.getElementById('a-predicate')!.focus();

		expect(moveFocusAcrossRow(list, document.activeElement!, -1)).toBe(false);
		expect(moveFocusAcrossRow(list, document.activeElement!, 1)).toBe(true);
		expect(handed).toEqual(['values@0']);

		document.getElementById('card-literal')!.focus();

		expect(moveFocusAcrossRow(list, document.activeElement!, 1)).toBe(false);
		expect(moveFocusAcrossRow(list, document.activeElement!, -1)).toBe(true);
		expect(document.activeElement?.id).toBe('card-predicate');

		document.getElementById('b-text')!.focus();
		moveFocusAcrossRow(list, document.activeElement!, -1);

		expect(document.activeElement?.id).toBe('b-predicate');
		expect(list.getAttribute('data-focus-column')).toBe('predicate');
	});

	it('goes from the predicate into the nested card a box starts with, which leaves no gap before it', () => {
		const list = render(row('a', box('values', [nestedCard('card'), 'pill'], '2')));
		const handed = trackBoxes();

		document.getElementById('a-predicate')!.focus();

		expect(moveFocusAcrossRow(list, document.activeElement!, 1)).toBe(true);
		expect(document.activeElement?.id).toBe('card-literal');
		expect(handed).toEqual([]);
	});

	it('does nothing at a stop of both columns', () => {
		const list = render(row('a', '<textarea id="text" class="literal-field-input"></textarea>') + addRow('add'));

		document.getElementById('add')!.focus();

		expect(moveFocusAcrossRow(list, document.activeElement!, 1)).toBe(false);
		expect(moveFocusAcrossRow(list, document.activeElement!, -1)).toBe(false);
		expect(document.activeElement?.id).toBe('add');
	});
});
