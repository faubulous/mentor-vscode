import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { MenuControl } from '../hooks/use-menu';
import { Menu } from './menu';
import { MenuButton } from './menu-button';

/**
 * What the ⋮ menu of a comment does with it; an action that is absent is shown disabled.
 */
export interface CommentMenuActions {
	/**
	 * Open the comment for editing, where it is not edited already.
	 */
	onEdit?: () => void;

	/**
	 * Move the comment one place up among the blocks of the form.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the comment one place down among the blocks of the form.
	 */
	onMoveDown?: () => void;

	/**
	 * Remove the comment.
	 */
	onRemove: () => void;
}

/**
 * Properties of the {@link CommentMenu} component.
 */
export interface CommentMenuProps {
	/**
	 * What the menu does with the comment.
	 */
	actions: CommentMenuActions;

	/**
	 * The menu, which a right-click on the comment and Shift+F10 open as well.
	 */
	control: MenuControl;
}

/**
 * The ⋮ button of a comment, shown while the pointer or the focus is on the comment, also while it
 * is edited, and its menu: Edit comment; Move up and Move down; Remove comment, each group under a
 * rule.
 * @param props What the menu does and its state.
 * @returns The button and the menu.
 */
export function CommentMenu({ actions, control }: CommentMenuProps): React.JSX.Element {
	const shortcuts = FormEditorCommandShortcuts;
	const { onEdit, onMoveUp, onMoveDown, onRemove } = actions;

	return (
		<span className="comment-menu">
			<MenuButton control={control} label="More actions for the comment" />
			<Menu
				control={control}
				label="Actions for the comment"
				groups={[
					[{ label: 'Edit comment', shortcut: 'Enter', disabled: !onEdit, onSelect: () => onEdit?.() }],
					[
						{ label: 'Move up', shortcut: shortcuts.moveUp.label, disabled: !onMoveUp, onSelect: () => onMoveUp?.() },
						{ label: 'Move down', shortcut: shortcuts.moveDown.label, disabled: !onMoveDown, onSelect: () => onMoveDown?.() }
					],
					[{ label: 'Remove comment', shortcut: shortcuts.remove.label, onSelect: onRemove }]
				]}
			/>
		</span>
	);
}
