import { DragEvent, RefObject, useEffect, useRef, useState } from 'react';
import { PropertyGroups } from '../state/property-groups';
import { StatementRowEntry } from '../state/statement-rows';
import { focusRowField } from '../components/row-focus';

/**
 * Before or after a row.
 */
type Placement = 'before' | 'after';

/**
 * What moves a row: its keys and the drag of its grip.
 */
export interface RowMoves {
	/**
	 * Move the row one place up; absent for the first row.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the row one place down; absent for the last row.
	 */
	onMoveDown?: () => void;

	/**
	 * Start dragging the row.
	 * @param event The event of the drag.
	 */
	onDragStart: (event: DragEvent<HTMLElement>) => void;

	/**
	 * End the drag, dropped or not.
	 */
	onDragEnd: () => void;
}

/**
 * How a row takes part in moving the rows of its card.
 */
export interface RowReorder {
	/**
	 * What moves the row, where it can be moved.
	 */
	moves?: RowMoves;

	/**
	 * Whether this row is the one being dragged.
	 */
	dragged?: boolean;

	/**
	 * Where the dragged row drops next to this row, while the pointer is over the list.
	 */
	dropPlacement?: Placement;
}

/**
 * How the list of the rows of a card takes a row dragged over it, while one of its rows is dragged.
 */
export interface RowListDrop {
	/**
	 * Mark where the dragged row drops, by the height of the pointer.
	 */
	onDragOver?: (event: DragEvent<HTMLElement>) => void;

	/**
	 * Stop marking a place once the pointer leaves the list.
	 */
	onDragLeave?: (event: DragEvent<HTMLElement>) => void;

	/**
	 * Drop the dragged row where the pointer is.
	 */
	onDrop?: (event: DragEvent<HTMLElement>) => void;
}

/**
 * How the rows of a card and their list take part in moving the rows.
 */
export interface RowReordering {
	/**
	 * How a row takes part, or `undefined` for a row that does not.
	 */
	reorderOf: (entry: StatementRowEntry) => RowReorder | undefined;

	/**
	 * How the list takes a dragged row.
	 */
	listDrop: RowListDrop;
}

/**
 * Where a dragged row drops: before or after a row.
 */
interface RowDrop {
	/**
	 * The row it drops next to.
	 */
	entry: StatementRowEntry;

	/**
	 * Whether it drops before or after that row.
	 */
	placement: Placement;
}

/**
 * The row a keyboard move left the focus with, which takes it back once the row stands in its new
 * place.
 */
interface FocusRequest {
	/**
	 * The IRI of the predicate of the row.
	 */
	predicate: string;

	/**
	 * The index the row had among the rows when it was moved.
	 */
	index: number;

	/**
	 * The element of the row that had the focus when it was moved.
	 */
	focused: HTMLElement | null;
}

/**
 * Move the rows of a card by dragging their grips. A dragged row drops into the gap
 * between the rows nearest to the pointer anywhere over the list, so over the row that leads the
 * card it goes first and over the Add property row it goes last, and a line marks the place;
 * Shift+↑ and Shift+↓ in a row move the row one place, and the element that had the focus keeps it
 * once the row stands in its new place. The rows
 * that only read can be moved next to, but not moved; a row for a new statement is neither, and
 * neither is a row that leads its group, which stays first in it. A row moves among the rows of its
 * group only: dragged past them, it drops at their end. A move that leaves the row where it is
 * writes nothing. The rows of a nested card move among themselves.
 * @param rows The rows of the card, in the order shown, without the row of the types.
 * @param listRef The element of the list, whose rows are its children.
 * @param groups The groups of the card.
 * @returns How the rows and the list take part.
 */
export function useRowReorder(rows: readonly StatementRowEntry[], listRef: RefObject<HTMLElement | null>, groups?: PropertyGroups): RowReordering {
	const [dragged, setDragged] = useState<string>();
	const [drop, setDrop] = useState<{ key: string; placement: Placement }>();
	// The place the drop line shows, as of the last drag event, which a render may not have caught up with.
	const shownDrop = useRef<{ key: string; placement: Placement }>(undefined);
	const [focusRequest, setFocusRequest] = useState<FocusRequest>();
	// Only rows the document writes have a place a move can take them from or to, but those that lead
	// their group, which stay first whatever the document says.
	const placed = rows.filter(entry => {
		const predicate = _predicateOf(entry);

		return predicate !== undefined && !groups?.isLeading(predicate) && entry.property?.values.some(value => !value.inferred) === true;
	});

	// The rows a row moves among: those of its group.
	const peersOf = (entry: StatementRowEntry): StatementRowEntry[] => {
		if (!groups) {
			return placed;
		}

		const group = groups.indexOf(_predicateOf(entry)!);

		return placed.filter(candidate => groups.indexOf(_predicateOf(candidate)!) === group);
	};

	// The moved row may lose the focus as it is put in its new place; the element that had it takes
	// it back, else the predicate of the row.
	useEffect(() => {
		if (!focusRequest || rows.filter(entry => _predicateOf(entry) !== undefined).findIndex(entry => _predicateOf(entry) === focusRequest.predicate) === focusRequest.index) {
			return;
		}

		setFocusRequest(undefined);

		if (document.activeElement && document.activeElement !== document.body) {
			return;
		}

		const focused = focusRequest.focused;

		const row = _rowOf(listRef.current, focusRequest.predicate);

		if (focused?.isConnected) {
			focused.focus();
		} else if (row) {
			focusRowField(row, 'predicate');
		}
	}, [rows, focusRequest, listRef]);

	const move = (entry: StatementRowEntry, target: StatementRowEntry, placement: Placement, byKeyboard: boolean): void => {
		const peers = peersOf(entry);
		const from = peers.indexOf(entry);
		const predicate = _predicateOf(entry);
		const targetPredicate = _predicateOf(target);

		if (!predicate || !targetPredicate || _indexAfterMove(from, peers.indexOf(target), placement) === from) {
			return;
		}

		entry.editor?.moveProperty({ target: targetPredicate, placement });

		if (byKeyboard) {
			setFocusRequest({ predicate, index: rows.filter(candidate => _predicateOf(candidate) !== undefined).indexOf(entry), focused: document.activeElement instanceof HTMLElement ? document.activeElement : null });
		}
	};

	const endDrag = (): void => {
		shownDrop.current = undefined;
		setDragged(undefined);
		setDrop(undefined);
	};

	const showDrop = (next: RowDrop | undefined): void => {
		shownDrop.current = next ? { key: next.entry.key, placement: next.placement } : undefined;

		if (next?.entry.key !== drop?.key || next?.placement !== drop?.placement) {
			setDrop(shownDrop.current);
		}
	};

	const dropAt = (clientY: number): RowDrop | undefined => {
		const source = placed.find(candidate => candidate.key === dragged);

		if (!source) {
			return undefined;
		}

		const peers = peersOf(source);
		const from = peers.indexOf(source);
		const gap = _gapAt(_rowElementsOf(listRef.current, peers), clientY);

		if (gap === from || gap === from + 1) {
			return undefined;
		}

		return gap < peers.length ? { entry: peers[gap], placement: 'before' } : { entry: peers[peers.length - 1], placement: 'after' };
	};

	const listDrop: RowListDrop = dragged === undefined ? {} : {
		onDragOver: event => {
			const target = dropAt(event.clientY);

			event.stopPropagation();

			if (target) {
				event.preventDefault();
				event.dataTransfer.dropEffect = 'move';
			}

			showDrop(target);
		},
		onDragLeave: event => {
			const next = event.relatedTarget;

			if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
				showDrop(undefined);
			}
		},
		onDrop: event => {
			// The row goes where the drop line shows, not where the pointer of the drop event is: in a
			// webview the drop event may report another position than the drag events before it.
			const shown = shownDrop.current;
			const target = shown ? { entry: placed.find(candidate => candidate.key === shown.key), placement: shown.placement } : undefined;
			const source = placed.find(candidate => candidate.key === dragged);

			event.preventDefault();
			event.stopPropagation();
			endDrag();

			if (target?.entry && source) {
				move(source, target.entry, target.placement, false);
			}
		}
	};

	const reorderOf = (entry: StatementRowEntry): RowReorder | undefined => {
		if (!placed.includes(entry)) {
			return undefined;
		}

		const peers = peersOf(entry);
		const position = peers.indexOf(entry);
		const movable = entry.editor !== undefined && !entry.editor.isNew;
		const moves: RowMoves | undefined = movable
			? {
				onMoveUp: position > 0 ? () => move(entry, peers[position - 1], 'before', true) : undefined,
				onMoveDown: position < peers.length - 1 ? () => move(entry, peers[position + 1], 'after', true) : undefined,
				onDragStart: event => {
					_startDrag(event, _predicateOf(entry)!);
					setDragged(entry.key);
				},
				onDragEnd: endDrag
			}
			: undefined;

		return {
			moves,
			dragged: dragged === entry.key,
			dropPlacement: drop?.key === entry.key ? drop.placement : undefined
		};
	};

	return { reorderOf, listDrop };
}

/**
 * Start dragging a row by its grip. Nothing follows the pointer: the dimmed row and the
 * line that marks where it drops are enough.
 * @param event The event of the drag.
 * @param predicate The IRI of the predicate of the row.
 */
function _startDrag(event: DragEvent<HTMLElement>, predicate: string): void {
	event.stopPropagation();
	event.dataTransfer.effectAllowed = 'move';
	event.dataTransfer.setData('text/plain', predicate);

	_setEmptyDragImage(event);
}

/**
 * Make the image that follows the pointer while dragging empty. The browser takes the image of an
 * element in the document as the drag starts, so an empty element is added for that moment.
 * @param event The event of the drag.
 */
function _setEmptyDragImage(event: DragEvent<HTMLElement>): void {
	const empty = document.createElement('span');

	empty.style.position = 'fixed';
	empty.style.top = '0';
	empty.style.left = '0';
	empty.style.width = '1px';
	empty.style.height = '1px';
	empty.style.opacity = '0';
	document.body.appendChild(empty);
	event.dataTransfer.setDragImage(empty, 0, 0);
	setTimeout(() => empty.remove(), 0);
}

/**
 * The gap between rows a height falls into: the number of rows whose middle lies above it.
 * @param elements The elements of the rows, in order.
 * @param clientY The height, in the coordinates of the view.
 * @returns The index of the gap, from zero before the first row to the number of rows after the last.
 */
function _gapAt(elements: readonly Element[], clientY: number): number {
	return elements.filter(element => {
		const bounds = element.getBoundingClientRect();

		return bounds.top + bounds.height / 2 < clientY;
	}).length;
}

/**
 * Find the elements of rows among the children of their list.
 * @param list The element of the list.
 * @param entries The rows, each showing a property.
 * @returns The elements found, in the order of the rows.
 */
function _rowElementsOf(list: HTMLElement | null, entries: readonly StatementRowEntry[]): Element[] {
	const children = Array.from(list?.children ?? []);

	return entries.flatMap(entry => children.filter(child => child.getAttribute('data-predicate') === _predicateOf(entry)).slice(0, 1));
}

/**
 * The index a row has among the rows after it moves next to another.
 * @param from The index of the row.
 * @param to The index of the row it moves next to.
 * @param placement Whether it moves before or after that row.
 * @returns The index.
 */
function _indexAfterMove(from: number, to: number, placement: Placement): number {
	const index = placement === 'before' ? to : to + 1;

	return index > from ? index - 1 : index;
}

/**
 * The IRI of the predicate of a row, where the row shows a property.
 * @param entry The row.
 * @returns The IRI, or `undefined` for a row of a new statement.
 */
function _predicateOf(entry: StatementRowEntry): string | undefined {
	const term = entry.property?.predicate.term;

	return term?.termType === 'NamedNode' ? term.value : undefined;
}

/**
 * Find the row of a predicate among the rows of a list.
 * @param list The element of the list.
 * @param predicate The IRI of the predicate.
 * @returns The row, if the list shows it.
 */
function _rowOf(list: HTMLElement | null, predicate: string): HTMLElement | undefined {
	return Array.from(list?.children ?? []).find((child): child is HTMLElement => child instanceof HTMLElement && child.getAttribute('data-predicate') === predicate);
}
