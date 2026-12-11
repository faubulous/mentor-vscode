import { DragEvent } from 'react';

/**
 * What makes an element the handle a thing is dragged by, as the title bar of a card or the type
 * label of a nested card: the start and the end of the drag.
 */
export interface DragHandle {
	/**
	 * Start dragging the thing.
	 * @param event The event of the drag.
	 */
	onDragStart: (event: DragEvent<HTMLElement>) => void;

	/**
	 * End the drag, dropped or not.
	 */
	onDragEnd: () => void;
}
