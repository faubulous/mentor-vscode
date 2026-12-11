import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { MenuControl } from '../hooks/use-menu';
import { Menu, MenuItemData } from './menu';

/**
 * What the menu of a row can do with the row; an action that is absent is shown disabled.
 */
export interface RowMenuActions {
	/**
	 * Insert a row for a new property above the row, or below it.
	 * @param placement Where the new row goes.
	 */
	onInsert?: (placement: 'above' | 'below') => void;

	/**
	 * Open the comment above the property, empty where it has none.
	 */
	onComment?: () => void;

	/**
	 * Put the focus into the field of the predicate.
	 */
	onRename?: () => void;

	/**
	 * Move the row one place up.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the row one place down.
	 */
	onMoveDown?: () => void;

	/**
	 * Remove the row: the property with all its values.
	 */
	onRemove?: () => void;
}

/**
 * Properties of the {@link RowMenu} component.
 */
export interface RowMenuProps {
	/**
	 * The label of the property of the row, which the menu is named after.
	 */
	label: string;

	/**
	 * What the menu does with the row.
	 */
	actions: RowMenuActions;

	/**
	 * The menu, which the handle of the row, a right-click on the row and Shift+F10 open.
	 */
	control: MenuControl;
}

/**
 * The menu of a row, which opens under the handle of the row: Insert property above and below and
 * Add comment above; Rename property and Move up and down; and Remove property, each item with its
 * key. What the row cannot do is dimmed.
 * @param props The row and what its menu does.
 * @returns The menu, or nothing while it is closed.
 */
export function RowMenu({ label, actions, control }: RowMenuProps): React.JSX.Element | null {
	return <Menu control={control} label={`Actions for ${label}`} groups={_groupsOf(actions)} />;
}

/**
 * The items of the menu of a row, in groups.
 * @param actions What the menu does with the row.
 * @returns The groups of items.
 */
function _groupsOf(actions: RowMenuActions): MenuItemData[][] {
	const { onInsert, onComment, onRename, onMoveUp, onMoveDown, onRemove } = actions;
	const shortcuts = FormEditorCommandShortcuts;

	return [
		[
			{ label: 'Insert property above', shortcut: shortcuts.insertPropertyAbove.label, disabled: !onInsert, onSelect: () => onInsert?.('above') },
			{ label: 'Insert property below', shortcut: shortcuts.insertPropertyBelow.label, disabled: !onInsert, onSelect: () => onInsert?.('below') },
			{ label: 'Add comment above', shortcut: shortcuts.insertCommentAbove.label, disabled: !onComment, onSelect: () => onComment?.() }
		],
		[
			{ label: 'Rename property', shortcut: shortcuts.renameProperty.label, disabled: !onRename, onSelect: () => onRename?.() },
			{ label: 'Move up', shortcut: shortcuts.moveUp.label, disabled: !onMoveUp, onSelect: () => onMoveUp?.() },
			{ label: 'Move down', shortcut: shortcuts.moveDown.label, disabled: !onMoveDown, onSelect: () => onMoveDown?.() }
		],
		[{ label: 'Remove property', shortcut: shortcuts.remove.label, disabled: !onRemove, onSelect: () => onRemove?.() }]
	];
}
