import { ScopeKey } from '@src/utilities/config-scope';
import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { MenuControl } from '../hooks/use-menu';
import { Menu, MenuItemData } from './menu';
import { MenuButton } from './menu-button';

/**
 * What the ⋮ menu of a row can do with the row; an action that is absent is shown disabled.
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
	 * The label of the property of the row, which the button is named after.
	 */
	label: string;

	/**
	 * Who the property is pinned for, or `undefined` while it is not pinned.
	 */
	scope?: ScopeKey;

	/**
	 * The settings the property can be pinned in, in the order the menu offers them.
	 */
	pinScopes: readonly ScopeKey[];

	/**
	 * Pin the property in a scope, or unpin it; absent where the property cannot be pinned.
	 * @param scope Who to pin it for, or `undefined` to unpin it.
	 */
	onPin?: (scope: ScopeKey | undefined) => void;

	/**
	 * What the menu does with the row.
	 */
	actions: RowMenuActions;

	/**
	 * The menu, which a right-click on the row and Shift+F10 open as well.
	 */
	control: MenuControl;
}

/**
 * The label of the item of the menu for each scope a property can be pinned in.
 */
const PIN_SCOPE_LABELS: Readonly<Record<ScopeKey, string>> = {
	user: 'Pin for me',
	workspace: 'Pin for everyone'
};

/**
 * The ⋮ menu of a row, in the gutter on its right, shown while the pointer or the focus is in the
 * row: Insert property above and below and Add comment above; Rename property and Move up and down;
 * what the pin of the property can become; and Remove property, each item with its key. What the
 * row cannot do is dimmed. A pinned property shows a pin before the button at all times: outline
 * for oneself, filled for everyone.
 * @param props The row and what its menu does.
 * @returns The button and the menu.
 */
export function RowMenu({ label, scope, pinScopes, onPin, actions, control }: RowMenuProps): React.JSX.Element {
	return (
		<span className={`row-menu${scope ? ' is-pinned' : ''}`}>
			{scope && onPin && <vscode-icon className="row-menu-pin" name={scope === 'workspace' ? 'pinned' : 'pin'} size={13} title={scope === 'workspace' ? 'Pinned for everyone' : 'Pinned for you'}></vscode-icon>}
			<MenuButton control={control} label={`More actions for ${label}`} />
			<Menu control={control} label={`Actions for ${label}`} groups={_groupsOf(actions, scope, pinScopes, onPin)} />
		</span>
	);
}

/**
 * The items of the menu of a row, in groups.
 * @param actions What the menu does with the row.
 * @param scope Who the property is pinned for, if it is pinned.
 * @param pinScopes The settings it can be pinned in.
 * @param onPin Pins the property, where it can be pinned.
 * @returns The groups of items.
 */
function _groupsOf(actions: RowMenuActions, scope: ScopeKey | undefined, pinScopes: readonly ScopeKey[], onPin: RowMenuProps['onPin']): MenuItemData[][] {
	const { onInsert, onComment, onRename, onMoveUp, onMoveDown, onRemove } = actions;
	const shortcuts = FormEditorCommandShortcuts;
	const pins = onPin
		? [
			...pinScopes.filter(candidate => candidate !== scope).map(candidate => ({ label: PIN_SCOPE_LABELS[candidate], onSelect: () => onPin(candidate) })),
			...(scope ? [{ label: 'Unpin', onSelect: () => onPin(undefined) }] : [])
		]
		: [];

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
		pins,
		[{ label: 'Remove property', shortcut: shortcuts.remove.label, disabled: !onRemove, onSelect: () => onRemove?.() }]
	];
}
