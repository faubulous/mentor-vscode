import { getTypeRowSlotOf } from '../state/type-row-slot-context';
import { RowColumn, getRowColumnOf, putCaretAtEnd } from './row-focus';

/**
 * The column a stop of the focus belongs to: the predicates, the values, or both, as a comment and
 * the Add property row do, which a move in either column stops at.
 */
export type FocusStopColumn = RowColumn | 'both';

/**
 * A place in a card the focus moves to by Ctrl+↑ and Ctrl+↓: a field, or a gap among the values of
 * a box, whose caret stands there.
 */
export interface FocusStop {
	/**
	 * The field, or the box of values.
	 */
	element: HTMLElement;

	/**
	 * The column the stop belongs to.
	 */
	column: FocusStopColumn;

	/**
	 * The gap among the values of a box; `undefined` for a field.
	 */
	gap?: number;

	/**
	 * Whether a move stops there: a gap of a box that is no stop still tells where a caret is.
	 */
	isStop: boolean;
}

/**
 * The event a box of values is handed the gap its caret goes to by, as it takes the focus.
 */
export const VALUE_BOX_FOCUS_EVENT = 'value-box-focus';

/**
 * The fields that are stops, with the column each belongs to, tried in this order: rendered and
 * edited comments and the Add property row; predicates and those that only read among them; the
 * literals, the text of the resources and expressions, and the chevron of a collapsed nested card,
 * which stands among the values.
 */
const FIELD_STOPS: ReadonlyArray<readonly [string, FocusStopColumn]> = [
	['.comment-body[tabindex="0"], .add-property-row .input-field', 'both'],
	['.statement-predicate > .combobox > .input-field, .statement-predicate[tabindex], .statement-predicate-text[tabindex]', 'predicate'],
	['.literal-field-input, .value-text-editor, .nested-card-chevron[tabindex="0"]', 'value']
];

/**
 * A box of values whose gaps are stops.
 */
const BOX_SELECTOR = '.resource-values[data-stop-gaps]';

/**
 * What holds no stop: hidden parts, and the box shown only while it has the focus after the
 * literals of a row, which Enter in a literal reaches instead.
 */
const SKIPPED_SELECTOR = '[hidden], .is-on-intent';

/**
 * The attribute of the list of a card that keeps the column the focus last moved in, which a move from a stop
 * of both columns goes on in.
 */
const COLUMN_ATTRIBUTE = 'data-focus-column';

/**
 * The stops of the focus in a card, in the order they are read: the row of the types first where
 * the title bar of the card holds it, nested cards in the gaps of the boxes that hold them, hidden
 * parts left out.
 * @param root The list of the card.
 * @returns The stops, with the gaps of the boxes that are no stops.
 */
export function collectFocusStops(root: Element): FocusStop[] {
	const stops: FocusStop[] = [];
	const typeRowSlot = getTypeRowSlotOf(root);

	if (typeRowSlot) {
		_collectInto(typeRowSlot, stops);
	}

	_collectInto(root, stops);

	return stops;
}

/**
 * Move the focus to the next or the previous stop of its column in a card, nested or not, the caret
 * at the end of the text of a field. From a stop of both columns the move goes on in the column it
 * last moved in.
 * @param root The list of the card.
 * @param target The element with the focus.
 * @param step `1` for the next stop, `-1` for the previous one.
 * @returns Whether a stop took the focus.
 */
export function moveFocusInReadingOrder(root: HTMLElement, target: Element, step: 1 | -1): boolean {
	const stops = collectFocusStops(root);
	const current = _currentOf(root, stops, target, step);
	const start = current.exact ? _startAfter(stops, current.index, step) : current.index;

	return _focusNext(root, stops, start, step, current.column);
}

/**
 * Where a move from the place of the focus looks for the next stop: past that place, and going down
 * from a caret inside a line of values, past the end of that line too, so the move leaves the line
 * as it does from its end.
 * @param stops The stops.
 * @param index The place of the focus among the stops.
 * @param step The direction of the move.
 * @returns The place to look from.
 */
function _startAfter(stops: readonly FocusStop[], index: number, step: 1 | -1): number {
	const current = stops[index];

	if (step < 0 || current.isStop || current.gap === undefined) {
		return index + step;
	}

	const lineEnd = stops.findIndex((stop, position) => position > index && stop.isStop);

	return lineEnd >= 0 && stops[lineEnd].element === current.element ? lineEnd + 1 : index + step;
}

/**
 * Move the focus to the first or the last stop of a card, as Ctrl+↓ from its chevron and Ctrl+↑ from
 * the chevron of the card after it go into it: of a column, else of the one the card keeps from the
 * last move, or of both columns.
 * @param root The list of the card.
 * @param step `1` for the first stop, `-1` for the last one.
 * @param column The column; the one the card keeps by default.
 * @returns Whether a stop took the focus; `false` while the card has none.
 */
export function focusCardEdge(root: HTMLElement, step: 1 | -1, column?: RowColumn): boolean {
	const stops = collectFocusStops(root);
	const kept: RowColumn = root.getAttribute(COLUMN_ATTRIBUTE) === 'predicate' ? 'predicate' : 'value';

	return _focusNext(root, stops, step > 0 ? 0 : stops.length - 1, step, column ?? kept);
}

/**
 * Move the focus out of the nested card that holds it, to the next or the previous stop of its
 * column around the card.
 * @param root The list of the card.
 * @param target The element with the focus.
 * @param step `1` for the stop after the card, `-1` for the one before it.
 * @returns Whether a stop took the focus; `false` outside of a nested card.
 */
export function leaveNestedCard(root: HTMLElement, target: Element, step: 1 | -1): boolean {
	const card = target.closest('.resource-card.is-nested');

	if (!card || !root.contains(card)) {
		return false;
	}

	const stops = collectFocusStops(root);
	const inside = stops.flatMap((stop, index) => card.contains(stop.element) ? [index] : []);

	if (inside.length === 0) {
		return false;
	}

	const start = step > 0 ? inside[inside.length - 1] + 1 : inside[0] - 1;

	return _focusNext(root, stops, start, step, _currentOf(root, stops, target, step).column);
}

/**
 * Move the focus to the other cell of the row it is in, by Ctrl+← and Ctrl+→: from the predicate to
 * the caret before the first value of the row, or to the first stop among its values, which may lie
 * in a nested card the values start with, or from a value to the predicate of its row; from the chevron of a collapsed nested card, to
 * the predicate of the row the card stands in. The column moved to is the one a move by
 * Ctrl+↑ and Ctrl+↓ goes on in.
 * @param root The list of the card.
 * @param target The element with the focus.
 * @param step `1` from the predicate to the values, `-1` from a value to the predicate.
 * @returns Whether a stop took the focus; `false` where the focus already is in that cell, or at a
 * stop of both columns.
 */
export function moveFocusAcrossRow(root: HTMLElement, target: Element, step: 1 | -1): boolean {
	const stops = collectFocusStops(root);
	const position = _positionOf(stops, target, step);
	const current = position.exact ? stops[position.index] : undefined;
	const row = current?.element.closest('.statement-line');
	const column: RowColumn = step > 0 ? 'value' : 'predicate';

	if (!current || !row || current.column === 'both' || current.column === column) {
		return false;
	}

	const next = step > 0 ? _firstValueStopOf(stops, position.index, row) : _predicateStopOf(stops, row);

	if (!next) {
		return false;
	}

	_focusStop(next);
	root.setAttribute(COLUMN_ATTRIBUTE, column);

	return true;
}

/**
 * The stop the focus goes to from the predicate of a row into its values, as reading goes on from
 * the predicate: the gap before the first value of a box, where no nested card starts the box, else
 * the first stop among the values.
 * @param stops The stops.
 * @param start The place of the predicate among the stops.
 * @param row The row.
 * @returns The stop, or `undefined` where the values of the row hold none.
 */
function _firstValueStopOf(stops: readonly FocusStop[], start: number, row: Element): FocusStop | undefined {
	const isEntry = (stop: FocusStop): boolean => stop.isStop || (stop.gap === 0 && !_startsWithBlock(stop.element));

	return stops.slice(start + 1).find(stop => stop.column === 'value' && row.contains(stop.element) && isEntry(stop));
}

/**
 * Indicate whether a nested card starts a box of values, which leaves no gap before it to stop at.
 * @param box The box.
 * @returns `true` where the first value of the box is a nested card.
 */
function _startsWithBlock(box: HTMLElement): boolean {
	return box.querySelector(':scope > .resource-values-block[data-position="0"]') !== null;
}

/**
 * The predicate of a row among the stops; for the header of a collapsed nested card, which shows no
 * type, that of the row the card stands in.
 * @param stops The stops.
 * @param row The row.
 * @returns The stop of the predicate, or `undefined` where the row has none that takes the focus.
 */
function _predicateStopOf(stops: readonly FocusStop[], row: Element): FocusStop | undefined {
	const own = stops.find(stop => stop.column === 'predicate' && stop.element.closest('.statement-line') === row);
	const outer = row.matches('.is-card-header') ? row.parentElement?.closest('.statement-line') : null;

	return own ?? (outer ? _predicateStopOf(stops, outer) : undefined);
}

/**
 * Collect the stops in an element, in the order of the document.
 * @param element The element.
 * @param stops The stops so far, which the stops of the element are added to.
 */
function _collectInto(element: Element, stops: FocusStop[]): void {
	for (const child of Array.from(element.children)) {
		if (child.matches(SKIPPED_SELECTOR)) {
			continue;
		}

		if (child.matches(BOX_SELECTOR)) {
			_collectBoxInto(child as HTMLElement, stops);
			continue;
		}

		const column = FIELD_STOPS.find(([selector]) => child.matches(selector))?.[1];

		if (column) {
			stops.push({ element: child as HTMLElement, column, isStop: true });
		} else {
			_collectInto(child, stops);
		}
	}
}

/**
 * Collect the gaps of a box of values, and between them the stops of the values it shows on lines
 * of their own, as the nested cards and the comments of values.
 * @param box The box.
 * @param stops The stops so far, which those of the box are added to.
 */
function _collectBoxInto(box: HTMLElement, stops: FocusStop[]): void {
	const stopGaps = new Set((box.dataset.stopGaps ?? '').split(' ').filter(Boolean).map(Number));
	const count = Number(box.dataset.count ?? 0);
	let gap = 0;

	const addGapsTo = (last: number): void => {
		for (; gap <= last; gap++) {
			stops.push({ element: box, column: 'value', gap, isStop: stopGaps.has(gap) });
		}
	};

	for (const line of Array.from(box.querySelectorAll<HTMLElement>(':scope > [data-position]'))) {
		addGapsTo(Number(line.dataset.position));
		_collectInto(line, stops);
	}

	addGapsTo(count);
}

/**
 * Where the focus stands among the stops, and the column a move from there goes in.
 * @param root The list of the card.
 * @param stops The stops.
 * @param target The element with the focus.
 * @param step The direction of the move.
 * @returns The place of the stop, whether the focus stands at it, and the column.
 */
function _currentOf(root: HTMLElement, stops: readonly FocusStop[], target: Element, step: 1 | -1): { index: number; exact: boolean; column: RowColumn } {
	const position = _positionOf(stops, target, step);

	return { ...position, column: _columnOf(root, stops[position.index], position.exact ? undefined : target) };
}

/**
 * Where the focus stands among the stops: at a stop, or between two where its element is none.
 * @param stops The stops.
 * @param target The element with the focus.
 * @param step The direction of the move, which tells the stop to go on from where the focus stands
 * at none: the first after it going forward, the last before it going back.
 * @returns The place of the stop, and whether the focus stands at it.
 */
function _positionOf(stops: readonly FocusStop[], target: Element, step: 1 | -1): { index: number; exact: boolean } {
	const box = target.closest<HTMLElement>('.resource-values');
	const inBoxField = box !== null && box.querySelector(':scope > .combobox')?.contains(target) === true;
	const exact = inBoxField
		? stops.findIndex(stop => stop.element === box && stop.gap === Number(box.dataset.caret))
		: stops.findIndex(stop => stop.gap === undefined && stop.element.contains(target));

	if (exact >= 0) {
		return { index: exact, exact: true };
	}

	const after = stops.findIndex(stop => _follows(stop.element, target));

	if (step > 0) {
		return { index: after < 0 ? stops.length : after, exact: false };
	}

	return { index: (after < 0 ? stops.length : after) - 1, exact: false };
}

/**
 * Indicate whether an element comes after another in the document, and does not hold it.
 * @param element The element.
 * @param other The other element.
 * @returns `true` when the element follows.
 */
function _follows(element: Element, other: Element): boolean {
	return !element.contains(other) && (other.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

/**
 * The column a move goes in: that of the stop it starts at, else the one the card keeps from the
 * last move, else that of the element with the focus. A move from a stop of one column is kept.
 * @param root The list of the card.
 * @param stop The stop the focus stands at, or the next one where it stands at none.
 * @param target The element with the focus where it stands at no stop.
 * @returns The column.
 */
function _columnOf(root: HTMLElement, stop: FocusStop | undefined, target: Element | undefined): RowColumn {
	const own = target ? getRowColumnOf(target) : stop?.column;

	if (own === 'predicate' || own === 'value') {
		root.setAttribute(COLUMN_ATTRIBUTE, own);

		return own;
	}

	return root.getAttribute(COLUMN_ATTRIBUTE) === 'predicate' ? 'predicate' : 'value';
}

/**
 * Focus the first stop of a column from a place on in a direction.
 * @param root The list of the card.
 * @param stops The stops.
 * @param start The place to look from, included.
 * @param step The direction.
 * @param column The column.
 * @returns Whether a stop took the focus.
 */
function _focusNext(root: HTMLElement, stops: readonly FocusStop[], start: number, step: 1 | -1, column: RowColumn): boolean {
	for (let index = start; index >= 0 && index < stops.length; index += step) {
		const stop = stops[index];

		if (stop.isStop && (stop.column === column || stop.column === 'both')) {
			_focusStop(stop);
			root.setAttribute(COLUMN_ATTRIBUTE, column);

			return true;
		}
	}

	return false;
}

/**
 * Put the focus at a stop: into a field, the caret at the end of its text, or into a box, its caret
 * in the gap.
 * @param stop The stop.
 */
function _focusStop(stop: FocusStop): void {
	if (stop.gap !== undefined) {
		stop.element.dispatchEvent(new CustomEvent<number>(VALUE_BOX_FOCUS_EVENT, { detail: stop.gap }));

		return;
	}

	stop.element.focus();
	putCaretAtEnd(stop.element);
}
