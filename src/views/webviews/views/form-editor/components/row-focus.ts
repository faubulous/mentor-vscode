/**
 * The column of a row the focus is in: the field of the predicate, or the values.
 */
export type RowColumn = 'predicate' | 'value';

/**
 * The fields among the values of a row that take the focus, the kinds in the order they are tried:
 * the text of a literal, the input of a new value and a link that asks for a value, before a
 * rendered comment above a value.
 */
const VALUE_FIELD_SELECTORS = ['.literal-field-input, .is-adder .input-field, .add-link', '.comment-body[tabindex="0"]'];

/**
 * The rows of a list of statements, leaving out those of the lists nested in it.
 * @param list The element of the list.
 * @returns The rows, in order.
 */
export function getRowsOf(list: Element): HTMLElement[] {
	return Array.from(list.querySelectorAll<HTMLElement>(':scope > .statement-line'));
}

/**
 * The Add property button that ends a list of statements.
 * @param list The element of the list.
 * @returns The button, or `null` where the list has none.
 */
export function getAddPropertyButtonOf(list: Element): HTMLElement | null {
	return list.querySelector<HTMLElement>(':scope > .property-actions-row');
}

/**
 * The column of a row an element is in.
 * @param target The element.
 * @returns The column.
 */
export function getRowColumnOf(target: Element): RowColumn {
	return target.closest('.statement-predicate') ? 'predicate' : 'value';
}

/**
 * Move the focus into a column of a row: the field of its predicate, or the first field among its
 * values that takes the focus.
 * @param row The element of the row.
 * @param column The column.
 * @returns Whether a field of the row took the focus.
 */
export function focusRowField(row: HTMLElement, column: RowColumn): boolean {
	const cells = row.querySelector<HTMLElement>(':scope > .statement-cells');

	if (!cells) {
		return false;
	}

	const candidates = column === 'predicate'
		? Array.from(cells.querySelectorAll<HTMLElement>(':scope > .statement-predicate .input-field'))
		: VALUE_FIELD_SELECTORS.flatMap(selector => Array.from(cells.querySelectorAll<HTMLElement>(`:scope > .statement-values :is(${selector})`)));

	return candidates.some(_takesFocus) || (column === 'predicate' && focusRowField(row, 'value'));
}

/**
 * Move the focus from a row to the next or the previous row of its list that takes it, in the same
 * column; past the last row, to the Add property button of the list.
 * @param row The element of the row.
 * @param column The column the focus goes to.
 * @param step `1` for the next row, `-1` for the previous one.
 * @returns Whether a row, or the button, took the focus.
 */
export function focusSiblingRow(row: HTMLElement, column: RowColumn, step: 1 | -1): boolean {
	const list = row.parentElement;

	if (!list) {
		return false;
	}

	const rows = getRowsOf(list);
	const others = step > 0 ? rows.slice(rows.indexOf(row) + 1) : rows.slice(0, rows.indexOf(row)).reverse();

	if (others.some(other => focusRowField(other, column))) {
		return true;
	}

	const button = step > 0 ? getAddPropertyButtonOf(list) : null;

	return button !== null && _takesFocus(button);
}

/**
 * Move the focus from a row that goes to the row after it, else to the row before it, else to the
 * Add property button of its list.
 * @param row The element of the row.
 * @returns Whether an element took the focus.
 */
export function focusRowNeighbour(row: HTMLElement): boolean {
	const list = row.parentElement;
	const rows = list ? getRowsOf(list) : [];
	const index = rows.indexOf(row);
	const after = rows.slice(index + 1);
	const before = rows.slice(0, index).reverse();

	if ([...after, ...before].some(other => focusRowField(other, 'value'))) {
		return true;
	}

	const button = list ? getAddPropertyButtonOf(list) : null;

	return button !== null && _takesFocus(button);
}

/**
 * Focus an element where it takes the focus.
 * @param element The element.
 * @returns Whether it took it.
 */
function _takesFocus(element: HTMLElement): boolean {
	element.focus();

	const active = document.activeElement;

	return active === element || (active !== null && element.contains(active));
}

/**
 * Move the focus to the start of a card of the list: into the values of its first row that takes
 * it, else to its Add property button, or to its chevron while it is collapsed.
 * @param card The element of the card.
 * @returns Whether the focus is there, or `false` while the statements of an expanded card are not
 * drawn yet.
 */
export function focusCardStart(card: HTMLElement): boolean {
	if (!card.classList.contains('is-expanded')) {
		card.querySelector<HTMLElement>('.resource-card-chevron')?.focus();

		return true;
	}

	const list = card.querySelector<HTMLElement>('.resource-card-body > .statement-list');

	if (!list) {
		return false;
	}

	if (!getRowsOf(list).some(row => focusRowField(row, 'value'))) {
		getAddPropertyButtonOf(list)?.focus();
	}

	return true;
}
