/**
 * The column of a row the focus is in: the field of the predicate, or the values.
 */
export type RowColumn = 'predicate' | 'value';

/**
 * The fields among the values of a row that take the focus, the kinds in the order they are tried:
 * the text of a literal or of class expressions, the input of a list and the input of a new value,
 * before a rendered comment above a value.
 */
const VALUE_FIELD_SELECTORS = ['.literal-field-input, .value-text-editor, .list-value-field .input-field, .is-adder .input-field', '.comment-body[tabindex="0"]'];

/**
 * The rows of a list of statements, leaving out those of the lists nested in it.
 * @param list The element of the list.
 * @returns The rows, in order.
 */
export function getRowsOf(list: Element): HTMLElement[] {
	return Array.from(list.querySelectorAll<HTMLElement>(':scope > .statement-line'));
}

/**
 * The field of the Add property row that ends a list of statements.
 * @param list The element of the list.
 * @returns The field, or `null` where the list has none.
 */
export function getAddPropertyFieldOf(list: Element): HTMLElement | null {
	return list.querySelector<HTMLElement>(':scope > .add-property-row .input-field');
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
 * own values that takes the focus, not one of a nested card among them. The caret goes to the end
 * of the text of the field, wherever it stood before.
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

	const field = candidates.filter(candidate => candidate.closest('.statement-line') === row).find(_takesFocus);

	if (field) {
		putCaretAtEnd(field);

		return true;
	}

	return column === 'predicate' && focusRowField(row, 'value');
}

/**
 * Put the caret at the end of the text of a field: a text area, the input a VS Code text field
 * wraps, or the text of the values of a row; any other field is left as it is.
 * @param field The field.
 */
export function putCaretAtEnd(field: HTMLElement): void {
	if (field.matches('.value-text-editor')) {
		field.ownerDocument.getSelection()?.selectAllChildren(field);
		field.ownerDocument.getSelection()?.collapseToEnd();

		return;
	}

	const input = field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement
		? field
		: (field as HTMLElement & { wrappedElement?: HTMLInputElement | null }).wrappedElement;

	input?.setSelectionRange(input.value.length, input.value.length);
}

/**
 * Move the focus from a row that goes to the row after it, else to the row before it, else to the
 * Add property row of its list.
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

	const field = list ? getAddPropertyFieldOf(list) : null;

	return field !== null && _takesFocus(field);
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
 * it, else to its Add property row, or to its chevron while it is collapsed.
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
		getAddPropertyFieldOf(list)?.focus();
	}

	return true;
}

/**
 * Move the focus out of a field to the card it is in, as Escape leaves the editor of a cell for the
 * cell in a notebook: to the expander of the card, the own one of a nested card inside a nested card.
 * @param element The field, or any other element of the card.
 * @returns Whether an expander took the focus; `false` outside of a card, or in one without an
 * expander, as the header of the document.
 */
export function focusCardOf(element: Element): boolean {
	const card = element.closest<HTMLElement>('.resource-card');

	return card !== null && focusCardExpander(card);
}

/**
 * Leave a field for the card it is in, as Escape does: the focus goes to the expander of the card,
 * or to the row of the field in a card without an expander, as in the header of the document.
 * @param element The field.
 */
export function leaveToCard(element: Element): void {
	if (!focusCardOf(element)) {
		element.closest<HTMLElement>('.statement-line')?.focus();
	}
}

/**
 * Move the focus to the expander of a card, not to one of a card nested in it.
 * @param card The element of the card.
 * @returns Whether the expander took the focus.
 */
export function focusCardExpander(card: HTMLElement): boolean {
	const expander = Array.from(card.querySelectorAll<HTMLElement>('.card-expander')).find(element => element.closest('.resource-card') === card);

	expander?.focus();

	return expander !== undefined && document.activeElement === expander;
}
