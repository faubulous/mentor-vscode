import { DragEvent, KeyboardEvent } from 'react';
import { MenuControl } from '../hooks/use-menu';

/**
 * Properties of the {@link RowHandle} component.
 */
export interface RowHandleProps {
	/**
	 * The label of the property of the row, which the handle is named after.
	 */
	label: string;

	/**
	 * The menu of the row, which a click on the handle opens under it.
	 */
	control: MenuControl;

	/**
	 * Remove the row, as Delete does; absent where the row cannot be removed.
	 */
	onRemove?: () => void;

	/**
	 * Move the row one place up; absent where no row is above it.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the row one place down; absent where no row is below it.
	 */
	onMoveDown?: () => void;

	/**
	 * Start dragging the row; absent where the row cannot be moved.
	 * @param event The event of the drag.
	 */
	onDragStart?: (event: DragEvent<HTMLElement>) => void;

	/**
	 * End dragging the row, dropped or not.
	 */
	onDragEnd?: () => void;
}

/**
 * The handle of a row, in the gutter before the row while the pointer or the focus is in the row,
 * or its menu is open: dragging it moves the row among the rows of its card, and a click opens the
 * menu of the row under it. While it has the focus, Enter and Space open the menu, ↑ and ↓ move the
 * row one place and Delete and Backspace remove it. It is no Tab stop, as Shift+F10 opens the menu
 * from any field of the row.
 * @param props The row, its menu and what the keys do.
 * @returns The handle.
 */
export function RowHandle(props: RowHandleProps): React.JSX.Element {
	const { control, onDragStart, onDragEnd } = props;
	const movable = onDragStart !== undefined;

	const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
		const action = _keyActionOf(event, props);

		if (action === null) {
			return;
		}

		event.preventDefault();
		event.stopPropagation();
		action?.();
	};

	return (
		<button
			ref={control.buttonRef}
			type="button"
			className="icon-button row-grip row-handle"
			tabIndex={-1}
			aria-label={_nameOf(props)}
			aria-haspopup="menu"
			aria-expanded={control.placement !== undefined}
			title={movable ? 'Drag to move, click for actions' : 'Actions'}
			draggable={movable}
			onDragStart={onDragStart}
			onDragEnd={onDragEnd}
			onClick={control.toggleAtButton}
			onKeyDown={handleKeyDown}
		>
			<vscode-icon name="gripper" size={14}></vscode-icon>
		</button>
	);
}

/**
 * What a key pressed on the handle does.
 * @param event The key.
 * @param props What the handle can do.
 * @returns The action, `undefined` for a key the handle takes without acting, as Delete on a row
 * that cannot be removed, or `null` for a key it leaves alone, as Enter, which clicks the handle.
 */
function _keyActionOf(event: KeyboardEvent<HTMLElement>, props: RowHandleProps): (() => void) | undefined | null {
	if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
		return null;
	}

	switch (event.key) {
		case 'ArrowUp':
			return props.onMoveUp;
		case 'ArrowDown':
			return props.onMoveDown;
		case 'Delete':
		case 'Backspace':
			return props.onRemove;
		default:
			return null;
	}
}

/**
 * The name of the handle for assistive technology: the property and what the keys do with it.
 * @param props What the handle can do.
 * @returns The name.
 */
function _nameOf({ label, onDragStart, onRemove }: RowHandleProps): string {
	const keys = [
		onDragStart ? 'Drag or arrow up and down to move' : undefined,
		onRemove ? 'Delete to remove' : undefined
	].filter(key => key !== undefined);

	return `${label}: actions${keys.length > 0 ? `. ${keys.join(', ')}` : ''}`;
}
