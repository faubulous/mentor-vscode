import { DragEvent, RefObject, useEffect, useRef, useState } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { useFormEditorContext } from '../state/form-editor-context';
import { OperationWriter } from '../state/operation-writer';
import { ValueRowDrop } from './use-value-reorder';

/**
 * The class a value takes while a dragged comment would drop above it.
 */
const DROP_TARGET_CLASS = 'is-comment-drop';

/**
 * How the comment above a value moves to another value of its row.
 */
export interface ValueCommentMoves {
	/**
	 * Move the comment to the value before its own; absent for the first value.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the comment to the value after its own; absent for the last value.
	 */
	onMoveDown?: () => void;

	/**
	 * The grip that drags the comment onto another value.
	 */
	grip: {
		/**
		 * Start dragging the comment.
		 * @param event The event of the drag.
		 */
		onDragStart: (event: DragEvent<HTMLElement>) => void;

		/**
		 * End dragging the comment, dropped or not.
		 */
		onDragEnd: () => void;
	};
}

/**
 * How the comments above the values of a row move.
 */
export interface ValueCommentMoving {
	/**
	 * How the comment above a value moves.
	 * @param anchor The anchor of the value.
	 * @returns How it moves, or `undefined` where the row moves no comment.
	 */
	movesOf: (anchor: number) => ValueCommentMoves | undefined;

	/**
	 * The handlers of the row while a comment of it is dragged.
	 */
	rowDrop: ValueRowDrop;
}

/**
 * The row whose value comments move.
 */
export interface ValueCommentRow {
	/**
	 * The resource the row is about.
	 */
	subject: NamedNode | BlankNode;

	/**
	 * The IRI of the predicate of the row, once the document writes it.
	 */
	predicate?: string;

	/**
	 * The document version the row belongs to.
	 */
	version: number;

	/**
	 * The anchors of the values the document writes, by the index of each value among the values of
	 * the row, in the order the row shows them.
	 */
	values: readonly { index: number; anchor: number }[];
}

/**
 * Move the comments above the values of a row from one value to another, as the document writes
 * them: Move up and Move down, and ↑ and ↓ on the grip of a comment, give it to the value before or
 * after its own in the row, and the grip drags it onto any value of the row, which is marked while
 * the comment would drop above it. Where the other value has a comment already, the two are joined.
 * @param rowRef Holds the element of the row.
 * @param row The row and its values.
 * @param writable Whether the form can write the document.
 * @returns How the comments and the row take part.
 */
export function useValueCommentMoves(rowRef: RefObject<HTMLElement | null>, row: ValueCommentRow, writable: boolean): ValueCommentMoving {
	const { editing } = useFormEditorContext();
	const [dragged, setDragged] = useState<number>();
	const target = useRef<{ element: HTMLElement; anchor: number }>(undefined);
	const { subject, predicate, version, values } = row;

	// The mark of the value a comment would drop above goes with the drag.
	useEffect(() => {
		if (dragged === undefined) {
			_mark(target, undefined);
		}
	}, [dragged]);

	const move = (from: number, to: number): void => {
		if (!editing || !predicate || from === to) {
			return;
		}

		editing.requestWrite(new OperationWriter(subject, version, [{
			op: 'moveCommentTo',
			at: { kind: 'value', subject, predicate, anchor: from },
			to: { kind: 'value', subject, predicate, anchor: to }
		}]));
	};

	const endDrag = (): void => setDragged(undefined);

	const rowDrop: ValueRowDrop = dragged === undefined ? {} : {
		onDragOver: event => {
			const found = _valueAt(event.target, rowRef.current, values);

			event.stopPropagation();

			if (found && found.anchor !== dragged) {
				event.preventDefault();
				event.dataTransfer.dropEffect = 'move';
			}

			_mark(target, found && found.anchor !== dragged ? found : undefined);
		},
		onDragLeave: event => {
			const next = event.relatedTarget;

			if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
				_mark(target, undefined);
			}
		},
		onDrop: event => {
			// The comment goes to the value marked by the drag events, not where the drop event says.
			const anchor = target.current?.anchor;

			event.preventDefault();
			event.stopPropagation();
			endDrag();

			if (anchor !== undefined) {
				move(dragged, anchor);
			}
		}
	};

	const movesOf = (anchor: number): ValueCommentMoves | undefined => {
		const position = values.findIndex(value => value.anchor === anchor);

		if (!writable || !predicate || position < 0) {
			return undefined;
		}

		const previous = values[position - 1];
		const next = values[position + 1];

		return {
			onMoveUp: previous ? () => move(anchor, previous.anchor) : undefined,
			onMoveDown: next ? () => move(anchor, next.anchor) : undefined,
			grip: {
				onDragStart: event => {
					event.stopPropagation();
					event.dataTransfer.effectAllowed = 'move';
					event.dataTransfer.setData('text/plain', String(anchor));
					setDragged(anchor);
				},
				onDragEnd: endDrag
			}
		};
	};

	return { movesOf, rowDrop };
}

/**
 * The value of a row an element of a drag event is in: the innermost element with the index of a
 * value whose row is the row itself, not a row of a card nested in it.
 * @param eventTarget The target of the event.
 * @param row The element of the row.
 * @param values The values of the row the document writes.
 * @returns The element of the value and its anchor, or `undefined` outside the values.
 */
function _valueAt(eventTarget: EventTarget, row: HTMLElement | null, values: ValueCommentRow['values']): { element: HTMLElement; anchor: number } | undefined {
	let element = eventTarget instanceof Element ? eventTarget.closest<HTMLElement>('[data-value-index]') : null;

	while (element && element.closest('.statement-line') !== row) {
		element = element.parentElement?.closest<HTMLElement>('[data-value-index]') ?? null;
	}

	const index = element ? Number(element.getAttribute('data-value-index')) : undefined;
	const value = values.find(candidate => candidate.index === index);

	return element && value ? { element, anchor: value.anchor } : undefined;
}

/**
 * Mark the value a dragged comment would drop above, and unmark the one marked before.
 * @param target Holds the value marked.
 * @param next The value to mark, or `undefined` for none.
 */
function _mark(target: { current?: { element: HTMLElement; anchor: number } }, next: { element: HTMLElement; anchor: number } | undefined): void {
	if (target.current?.element === next?.element) {
		target.current = next;

		return;
	}

	target.current?.element.classList.remove(DROP_TARGET_CLASS);
	next?.element.classList.add(DROP_TARGET_CLASS);
	target.current = next;
}
