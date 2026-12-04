import { ScopeKey } from '@src/utilities/config-scope';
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
	 * The menu, which the handle of the row, its pin bar, a right-click on the row and Shift+F10 open.
	 */
	control: MenuControl;
}

/**
 * The item of the menu for each scope a property can be pinned in: its label, and who it is pinned for.
 */
const PIN_SCOPE_ITEMS: Readonly<Record<ScopeKey, { label: string; detail: string }>> = {
	user: { label: 'Pin for me', detail: 'only you' },
	workspace: { label: 'Pin for everyone', detail: 'shared' }
};

/**
 * The menu of a row, which opens under the handle of the row: the pin of the property, with the
 * scope it is pinned in drawn as chosen; Insert property above and below and Add comment above;
 * Rename property and Move up and down; and Remove property, each item with its key. What the row
 * cannot do is dimmed.
 * @param props The row and what its menu does.
 * @returns The menu, or nothing while it is closed.
 */
export function RowMenu({ label, scope, pinScopes, onPin, actions, control }: RowMenuProps): React.JSX.Element | null {
	return <Menu control={control} label={`Actions for ${label}`} groups={_groupsOf(actions, scope, pinScopes, onPin)} />;
}

/**
 * The pin a property takes next as P is pressed on the handle of its row: from none through the
 * scopes in the order they are offered, and back to none.
 * @param scope Who the property is pinned for, if it is pinned.
 * @param pinScopes The settings it can be pinned in, in order.
 * @returns The scope to pin it in, or `undefined` to unpin it.
 */
export function nextPinScopeOf(scope: ScopeKey | undefined, pinScopes: readonly ScopeKey[]): ScopeKey | undefined {
	const cycle = [undefined, ...pinScopes];

	return cycle[(cycle.indexOf(scope) + 1) % cycle.length];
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
	const pins: MenuItemData[] = onPin
		? [
			...pinScopes.map(candidate => ({
				...PIN_SCOPE_ITEMS[candidate],
				checked: candidate === scope,
				onSelect: () => {
					if (candidate !== scope) {
						onPin(candidate);
					}
				}
			})),
			...(scope ? [{ label: 'Unpin', onSelect: () => onPin(undefined) }] : [])
		]
		: [];

	return [
		pins,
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
