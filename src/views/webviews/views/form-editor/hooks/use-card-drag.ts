import { DragEvent, RefObject, useRef, useState } from 'react';
import { FormBlock } from '../state/form-block';
import { BlockPlaces } from './use-block-places';

/**
 * What makes the title bar of a card the handle it is dragged by.
 */
export interface TitleBarDrag {
	/**
	 * Start dragging the card.
	 * @param event The event of the drag.
	 */
	onDragStart: (event: DragEvent<HTMLElement>) => void;

	/**
	 * End the drag, dropped or not.
	 */
	onDragEnd: () => void;
}

/**
 * How the list of blocks takes a card dragged over it.
 */
export interface CardListDrop {
	/**
	 * Mark the insertion point nearest to the pointer as where the card drops.
	 */
	onDragOver?: (event: DragEvent<HTMLElement>) => void;

	/**
	 * Stop marking a place once the pointer leaves the list.
	 */
	onDragLeave?: (event: DragEvent<HTMLElement>) => void;

	/**
	 * Move the card to the place marked.
	 */
	onDrop?: (event: DragEvent<HTMLElement>) => void;
}

/**
 * The cards of a list of blocks as they are dragged by their title bars.
 */
export interface CardDrag {
	/**
	 * What makes the title bar of a card its handle.
	 * @param index The index of the block of the card among the blocks shown.
	 * @returns The handlers, or `undefined` where the card cannot be moved.
	 */
	titleBarDragOf: (index: number) => TitleBarDrag | undefined;

	/**
	 * The index of the block of the card being dragged.
	 */
	dragged?: number;

	/**
	 * The index of the block before whose insertion point the card drops, or the number of blocks
	 * for the insertion point at the end.
	 */
	dropGap?: number;

	/**
	 * How the list and its end take a dragged card.
	 */
	listDrop: CardListDrop;
}

/**
 * Move the cards of a list of blocks by dragging their title bars: while a card is dragged it is
 * dimmed, and the insertion point nearest to the pointer shows the line of the place it drops.
 * The places right before and after the card, and between it and the comments above it, which move
 * with it, are no move and show no line.
 * @param places The places of the blocks.
 * @param listRef Holds the list, whose blocks start with their insertion points.
 * @param endRef Holds the end of the list, which holds the last insertion point.
 * @returns The handles and the drop.
 */
export function useCardDrag(places: BlockPlaces, listRef: RefObject<HTMLElement | null>, endRef: RefObject<HTMLElement | null>): CardDrag {
	const [dragged, setDragged] = useState<number>();
	const [dropGap, setDropGap] = useState<number>();
	// The place the drop line shows, as of the last drag event, which a render may not have caught up with.
	const shownGap = useRef<number>(undefined);
	const blocks = places.shown;

	const showGap = (gap: number | undefined): void => {
		shownGap.current = gap;
		setDropGap(gap);
	};

	const endDrag = (): void => {
		shownGap.current = undefined;
		setDragged(undefined);
		setDropGap(undefined);
	};

	const titleBarDragOf = (index: number): TitleBarDrag | undefined => {
		if (!places.writable || blocks[index]?.kind !== 'resource' || places.cardActionsOf(index) === undefined) {
			return undefined;
		}

		return {
			onDragStart: event => {
				event.dataTransfer.effectAllowed = 'move';
				event.dataTransfer.setData('text/plain', blocks[index].id);
				setDragged(index);
			},
			onDragEnd: endDrag
		};
	};

	const gapAt = (clientY: number): number | undefined => {
		const gap = _nearestGap(listRef.current, endRef.current, blocks.length, clientY);
		const fixed = dragged === undefined ? undefined : _fixedGapsOf(blocks, dragged);

		return gap === undefined || !fixed || (gap >= fixed.first && gap <= fixed.last) ? undefined : gap;
	};

	const listDrop: CardListDrop = dragged === undefined ? {} : {
		onDragOver: event => {
			const gap = gapAt(event.clientY);

			if (gap !== undefined) {
				event.preventDefault();
				event.dataTransfer.dropEffect = 'move';
			}

			if (gap !== shownGap.current) {
				showGap(gap);
			}
		},
		onDragLeave: event => {
			const next = event.relatedTarget;

			if (!(next instanceof Node) || !(listRef.current?.contains(next) || endRef.current?.contains(next))) {
				showGap(undefined);
			}
		},
		onDrop: event => {
			// The card goes where the line shows, not where the pointer of the drop event is: in a
			// webview the drop event may report another position than the drag events before it.
			const gap = shownGap.current;
			const from = dragged;

			event.preventDefault();
			endDrag();

			if (gap !== undefined && from !== undefined) {
				places.moveCardTo(from, gap);
			}
		}
	};

	return { titleBarDragOf, dragged, dropGap, listDrop };
}

/**
 * The insertion point nearest to a height: of a block, before it, or at the end of the list.
 * @param list The list, whose blocks start with their insertion points.
 * @param end The end of the list, which holds the last insertion point.
 * @param count The number of blocks, which the last insertion point stands after.
 * @param clientY The height, in the coordinates of the view.
 * @returns The index of the block the insertion point stands before, or the number of blocks for
 * the end; `undefined` where none is drawn.
 */
function _nearestGap(list: HTMLElement | null, end: HTMLElement | null, count: number, clientY: number): number | undefined {
	const points = [
		...Array.from(list?.querySelectorAll<HTMLElement>(':scope > .form-block > .insertion-point') ?? [], point => ({ point, gap: Number(point.parentElement?.dataset.index) })),
		...Array.from(end?.querySelectorAll<HTMLElement>(':scope > .insertion-point') ?? [], point => ({ point, gap: count }))
	];
	let nearest: { gap: number; distance: number } | undefined;

	for (const { point, gap } of points) {
		const bounds = point.getBoundingClientRect();
		const distance = Math.abs(bounds.top + bounds.height / 2 - clientY);

		if (!nearest || distance < nearest.distance) {
			nearest = { gap, distance };
		}
	}

	return nearest?.gap;
}

/**
 * The places a card can be dropped at without moving: the insertion points between the comments
 * above it, which move with it, and the card, and the one right after the card.
 * @param blocks The blocks shown.
 * @param index The index of the block of the card.
 * @returns The first and the last of those insertion points, by the index of the block after them.
 */
function _fixedGapsOf(blocks: readonly FormBlock[], index: number): { first: number; last: number } {
	const card = blocks[index];
	let first = index;

	while (card.kind === 'resource' && first > 0) {
		const above = blocks[first - 1];

		if (above.kind !== 'comment' || above.anchor.kind !== 'resource' || !above.anchor.subject.equals(card.resource.subject)) {
			break;
		}

		first--;
	}

	return { first, last: index + 1 };
}
