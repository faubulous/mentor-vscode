import { DragEvent, KeyboardEvent } from 'react';

/**
 * Properties of the {@link RowGrip} component.
 */
export interface RowGripProps {
	/**
	 * The label of what the grip moves, which the grip is named after.
	 */
	label: string;

	/**
	 * The size of the icon of the grip, the size of the icons of values unless given.
	 */
	iconSize?: number;

	/**
	 * Move the item one place up; absent where none is above it.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the item one place down; absent where none is below it.
	 */
	onMoveDown?: () => void;

	/**
	 * Start dragging the item.
	 * @param event The event of the drag.
	 */
	onDragStart: (event: DragEvent<HTMLElement>) => void;

	/**
	 * End dragging the item, dropped or not.
	 */
	onDragEnd: () => void;
}

/**
 * The grip of a value or a comment in a row, shown beside it while the pointer or the focus is on
 * it: dragging it moves the item among the items around it, and ↑ and ↓ on the focused grip move
 * it one place. It is no Tab stop.
 * @param props The item and how it moves.
 * @returns The grip.
 */
export function RowGrip({ label, iconSize = 14, onMoveUp, onMoveDown, onDragStart, onDragEnd }: RowGripProps): React.JSX.Element {
	const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
		const move = event.key === 'ArrowUp' ? onMoveUp : event.key === 'ArrowDown' ? onMoveDown : undefined;

		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
			return;
		}

		event.preventDefault();
		event.stopPropagation();
		move?.();
	};

	return (
		<button
			type="button"
			className="icon-button row-grip"
			tabIndex={-1}
			aria-label={`Move ${label}`}
			title="Drag to move, or press ↑ or ↓"
			draggable
			onDragStart={onDragStart}
			onDragEnd={onDragEnd}
			onKeyDown={handleKeyDown}
		>
			<vscode-icon name="gripper" size={iconSize}></vscode-icon>
		</button>
	);
}
