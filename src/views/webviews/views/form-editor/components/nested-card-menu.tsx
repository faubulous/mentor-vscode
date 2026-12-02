import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { MenuControl } from '../hooks/use-menu';
import { Menu } from './menu';
import { MenuButton } from './menu-button';

/**
 * What the row holding the nested card of a blank node can do with the node.
 */
export interface NestedCardActions {
	/**
	 * Open the comment above the node, empty where it has none, as Ctrl+/ in its header does.
	 */
	onComment?: () => void;

	/**
	 * Move the node one place up among the values of its row that stand whole.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the node one place down among the values of its row that stand whole.
	 */
	onMoveDown?: () => void;

	/**
	 * Write a copy of the node after it; absent where the node cannot be copied there.
	 */
	onDuplicate?: () => void;

	/**
	 * Remove the node from its row and write the row.
	 */
	onRemove: () => void;
}

/**
 * Properties of the {@link NestedCardMenu} component.
 */
export interface NestedCardMenuProps {
	/**
	 * What the menu offers.
	 */
	actions: NestedCardActions;

	/**
	 * The menu, which a right-click on the card and Shift+F10 in its header open as well.
	 */
	control: MenuControl;
}

/**
 * The ⋮ button of the nested card of a blank node and its menu: Add comment above; Move up, Move
 * down and Duplicate; and Remove, each group under a rule.
 * @param props What the menu offers and its state.
 * @returns The button and the menu.
 */
export function NestedCardMenu({ actions, control }: NestedCardMenuProps): React.JSX.Element {
	const shortcuts = FormEditorCommandShortcuts;

	return (
		<span className="nested-card-menu">
			<MenuButton control={control} label="More actions" className="nested-card-more" />
			<Menu
				control={control}
				label="Actions for the node"
				groups={[
					actions.onComment ? [{ label: 'Add comment above', shortcut: shortcuts.insertCommentAbove.label, onSelect: actions.onComment }] : [],
					[
						{ label: 'Move up', shortcut: shortcuts.moveUp.label, disabled: !actions.onMoveUp, onSelect: () => actions.onMoveUp?.() },
						{ label: 'Move down', shortcut: shortcuts.moveDown.label, disabled: !actions.onMoveDown, onSelect: () => actions.onMoveDown?.() },
						{ label: 'Duplicate', disabled: !actions.onDuplicate, onSelect: () => actions.onDuplicate?.() }
					],
					[{ label: 'Remove', shortcut: shortcuts.remove.label, onSelect: actions.onRemove }]
				]}
			/>
		</span>
	);
}
