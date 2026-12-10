import { DragEvent, RefObject, useEffect, useRef, useState } from 'react';
import { StatementRowEditor } from '../state/statement-row-editor';

/**
 * Where a dragged value is dropped: before or after the value under the pointer.
 */
type Placement = 'before' | 'after';

/**
 * How a value that stands whole in its row, as the nested card of a blank node does, takes part in
 * moving the values of the row.
 */
export interface ValueReorder {
	/**
	 * The grip that drags the value, and its keys.
	 */
	grip: {
		/**
		 * Move the value one place up among the whole values; absent for the first.
		 */
		onMoveUp?: () => void;

		/**
		 * Move the value one place down among the whole values; absent for the last.
		 */
		onMoveDown?: () => void;

		/**
		 * Start dragging the value.
		 * @param event The event of the drag.
		 */
		onDragStart: (event: DragEvent<HTMLElement>) => void;

		/**
		 * End dragging the value, dropped or not.
		 */
		onDragEnd: () => void;
	};

	/**
	 * Whether the value is being dragged.
	 */
	dragged: boolean;

	/**
	 * Where the line that marks the drop stands next to this value, if it stands next to it.
	 */
	dropPlacement?: Placement;
}

/**
 * The handlers by which a row takes a dragged value anywhere over it.
 */
export interface ValueRowDrop {
	/**
	 * Show where the dragged value would drop: in the gap between the whole values nearest to the
	 * pointer.
	 * @param event The event of the drag.
	 */
	onDragOver?: (event: DragEvent<HTMLElement>) => void;

	/**
	 * Hide the line where the pointer leaves the row.
	 * @param event The event of the drag.
	 */
	onDragLeave?: (event: DragEvent<HTMLElement>) => void;

	/**
	 * Move the dragged value where the line shows.
	 * @param event The event of the drop.
	 */
	onDrop?: (event: DragEvent<HTMLElement>) => void;
}

/**
 * How the whole values of a row move.
 */
export interface ValueReordering {
	/**
	 * How a value takes part.
	 * @param index The index of the value among the values of the row.
	 * @returns How it takes part, or `undefined` where it does not move.
	 */
	reorderOf: (index: number) => ValueReorder | undefined;

	/**
	 * The handlers of the row while a value of it is dragged.
	 */
	rowDrop: ValueRowDrop;
}

/**
 * Move the values of a row that stand whole, as the nested cards of blank nodes do, among each
 * other: a grip before each drags it into the gap between the values nearest to the pointer
 * anywhere over the row, above the first, between two or below the last, and a line marks the
 * place; ↑ and ↓ on the grip, or Shift+↑ and Shift+↓ in the header of a nested card, move it one place.
 * A move writes the new order at once, a value written in a statement of its own moving with that
 * statement and the comments above it, and the element that had the focus keeps it.
 * @param indices The indices among the values of the row of the values that stand whole, in the
 * order shown.
 * @param editor Edits the row; nothing moves without it.
 * @param rowRef Holds the element of the row, whose whole values carry their index.
 * @returns How the values and the row take part.
 */
export function useValueReorder(indices: readonly number[], editor: StatementRowEditor | undefined, rowRef: RefObject<HTMLElement | null>): ValueReordering {
	const [dragged, setDragged] = useState<number>();
	const [drop, setDrop] = useState<ValueDrop>();
	// The place the line shows, as of the last drag event, which a render may not have caught up with.
	const shownDrop = useRef<ValueDrop>(undefined);
	const focused = useRef<HTMLElement | null>(null);

	// A value moved by the keyboard may lose the focus as it is put in its new place; the element
	// that had it takes it back.
	useEffect(() => {
		const element = focused.current;

		if (element?.isConnected && (!document.activeElement || document.activeElement === document.body)) {
			element.focus();
		}

		focused.current = null;
	});

	const move = (from: number, target: number, placement: Placement): void => {
		if (editor && _indexAfterMove(from, target, placement) !== from) {
			editor.moveValueNextTo(from, target, placement);
		}
	};

	const moveByKeyboard = (from: number, target: number, placement: Placement): void => {
		focused.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		move(from, target, placement);
	};

	const showDrop = (next: ValueDrop | undefined): void => {
		shownDrop.current = next;

		if (next?.index !== drop?.index || next?.placement !== drop?.placement) {
			setDrop(next);
		}
	};

	const endDrag = (): void => {
		shownDrop.current = undefined;
		setDragged(undefined);
		setDrop(undefined);
	};

	const rowDrop: ValueRowDrop = dragged === undefined ? {} : {
		onDragOver: event => {
			const target = _dropAt(rowRef.current, indices, dragged, event.clientY);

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
			// The value goes where the line shows, not where the pointer of the drop event is: in a
			// webview the drop event may report another position than the drag events before it.
			const target = shownDrop.current;

			event.preventDefault();
			event.stopPropagation();
			endDrag();

			if (target) {
				move(dragged, target.index, target.placement);
			}
		}
	};

	const reorderOf = (index: number): ValueReorder | undefined => {
		const position = indices.indexOf(index);

		if (!editor || position < 0 || indices.length < 2) {
			return undefined;
		}

		const previous = indices[position - 1];
		const next = indices[position + 1];

		return {
			grip: {
				onMoveUp: previous !== undefined ? () => moveByKeyboard(index, previous, 'before') : undefined,
				onMoveDown: next !== undefined ? () => moveByKeyboard(index, next, 'after') : undefined,
				onDragStart: event => {
					event.stopPropagation();
					event.dataTransfer.effectAllowed = 'move';
					event.dataTransfer.setData('text/plain', String(index));
					setDragged(index);
				},
				onDragEnd: endDrag
			},
			dragged: dragged === index,
			dropPlacement: drop?.index === index ? drop.placement : undefined
		};
	};

	return { reorderOf, rowDrop };
}

/**
 * Where a dragged value drops.
 */
interface ValueDrop {
	/**
	 * The index of the value the line stands next to.
	 */
	index: number;

	/**
	 * Whether the line stands before or after that value.
	 */
	placement: Placement;
}

/**
 * Where a dragged value drops at a height: in the gap between the whole values of the row nearest
 * to it, unless the value would stay where it is.
 * @param row The element of the row.
 * @param indices The indices of the whole values, in the order shown.
 * @param dragged The index of the dragged value.
 * @param clientY The height of the pointer in the viewport.
 * @returns The place, or `undefined` where the value would not move.
 */
function _dropAt(row: HTMLElement | null, indices: readonly number[], dragged: number, clientY: number): ValueDrop | undefined {
	const elements = indices.map(index => row?.querySelector<HTMLElement>(`:scope > .statement-cells > .statement-values > [data-whole-index="${index}"]`));
	const gap = elements.findIndex(element => element && clientY < element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2);
	const at = gap < 0 ? indices.length : gap;
	const from = indices.indexOf(dragged);

	if (at === from || at === from + 1) {
		return undefined;
	}

	return at < indices.length ? { index: indices[at], placement: 'before' } : { index: indices[indices.length - 1], placement: 'after' };
}

/**
 * The index a value has after it is moved before or after another.
 * @param from The index of the value.
 * @param target The index of the value it is moved next to.
 * @param placement Whether it goes before or after that value.
 * @returns The index afterwards.
 */
function _indexAfterMove(from: number, target: number, placement: Placement): number {
	const index = placement === 'before' ? target : target + 1;

	return index > from ? index - 1 : index;
}
