import type { DragEvent } from 'react';
import { useCallback, useRef, useState } from 'react';

/**
 * The properties a list that reorders its items by dragging spreads on its parts.
 */
export interface ListReorder {
	/**
	 * Spread on the element around the items: drops land wherever in the list they are let go.
	 */
	listProps: {
		onDragOver: (event: DragEvent) => void;
		onDrop: (event: DragEvent) => void;
	};

	/**
	 * The properties of an item: it is dragged from its handle and shows where a dragged item goes.
	 * @param index The place of the item in the list.
	 * @returns The properties.
	 */
	itemProps(index: number): {
		className: string;
		draggable: true;
		onDragStart: (event: DragEvent) => void;
		onDragEnd: () => void;
		onDragOver: (event: DragEvent) => void;
	};

	/**
	 * The properties of the handle of an item, the only part an item is dragged by.
	 * @param index The place of the item in the list.
	 * @returns The properties.
	 */
	handleProps(index: number): {
		onPointerDown: () => void;
		onPointerUp: () => void;
	};
}

/**
 * Reorder the items of a list by dragging them by their handles. The dragged item is faded, and a
 * line before or after the item under the pointer shows where it goes; the styles are those of the
 * shared webview stylesheet.
 * @param onMove Takes a move: the place of the item and the place it ends up at.
 * @returns The properties of the list, its items and their handles.
 */
export function useListReorder(onMove: (from: number, to: number) => void): ListReorder {
	const [dragIndex, setDragIndex] = useState<number | null>(null);
	const [dropIndex, setDropIndex] = useState<number | null>(null);
	const [dropBefore, setDropBefore] = useState(true);

	// The item whose handle is pressed: an item is dragged only from its handle.
	const activeHandle = useRef<number | null>(null);

	const reset = useCallback(() => {
		activeHandle.current = null;
		setDragIndex(null);
		setDropIndex(null);
	}, []);

	const handleDragStart = useCallback((event: DragEvent, index: number) => {
		if (activeHandle.current !== index) {
			event.preventDefault();

			return;
		}

		setDragIndex(index);

		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', String(index));
		event.dataTransfer.setDragImage(event.currentTarget as HTMLElement, 20, 10);
	}, []);

	const handleItemDragOver = useCallback((event: DragEvent, index: number) => {
		if (dragIndex === null) {
			return;
		}

		event.preventDefault();
		event.dataTransfer.dropEffect = 'move';

		if (index === dragIndex) {
			return;
		}

		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();

		setDropIndex(index);
		setDropBefore(event.clientY < rect.top + rect.height / 2);
	}, [dragIndex]);

	// The list takes the drop, so a drop on a field, an icon or the dragged item itself moves the
	// item to the place last shown.
	const handleListDragOver = useCallback((event: DragEvent) => {
		if (dragIndex === null) {
			return;
		}

		event.preventDefault();
		event.dataTransfer.dropEffect = 'move';
	}, [dragIndex]);

	const handleListDrop = useCallback((event: DragEvent) => {
		event.preventDefault();

		if (dragIndex !== null && dropIndex !== null) {
			const insertIndex = dropBefore ? dropIndex : dropIndex + 1;
			const targetIndex = dragIndex < insertIndex ? insertIndex - 1 : insertIndex;

			if (targetIndex !== dragIndex) {
				onMove(dragIndex, targetIndex);
			}
		}

		reset();
	}, [dragIndex, dropIndex, dropBefore, onMove, reset]);

	return {
		listProps: { onDragOver: handleListDragOver, onDrop: handleListDrop },
		itemProps: index => ({
			className: _itemClassName(index, dragIndex, dropIndex, dropBefore),
			draggable: true,
			onDragStart: event => handleDragStart(event, index),
			onDragEnd: reset,
			onDragOver: event => handleItemDragOver(event, index)
		}),
		handleProps: index => ({
			onPointerDown: () => { activeHandle.current = index; },
			onPointerUp: () => { activeHandle.current = null; }
		})
	};
}

/**
 * The classes of an item while an item is dragged.
 * @param index The place of the item.
 * @param dragIndex The place of the dragged item.
 * @param dropIndex The place of the item the dragged one is shown next to.
 * @param dropBefore Whether it is shown before that item.
 * @returns The classes.
 */
function _itemClassName(index: number, dragIndex: number | null, dropIndex: number | null, dropBefore: boolean): string {
	const classes = ['list-reorder-item'];

	if (dragIndex === index) {
		classes.push('is-dragging');
	} else if (dropIndex === index) {
		classes.push(dropBefore ? 'drop-before' : 'drop-after');
	}

	return classes.join(' ');
}
