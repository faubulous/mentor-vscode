import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { MenuControl } from '../hooks/use-menu';
import { Menu, MenuItemData } from './menu';
import { MenuButton } from './menu-button';

/**
 * The state of the card the ⋮ menu of a card shows and what its items do; an action that changes
 * the document and is absent is shown disabled, any other absent action is left out.
 */
export interface ResourceCardMenuState {
	/**
	 * Whether the card is expanded, which names the item that toggles it.
	 */
	expanded: boolean;

	/**
	 * The prefixed name of the resource, which Copy IRI shows beside it.
	 */
	prefixedName?: string;

	/**
	 * Expand the card, or collapse it again; absent where the card does neither.
	 */
	onToggle?: () => void;

	/**
	 * Expand every nested card of the card; absent where it has none.
	 */
	onExpandNested?: () => void;

	/**
	 * Collapse every nested card of the card; absent where it has none.
	 */
	onCollapseNested?: () => void;

	/**
	 * Add a row for a new property at the end of the card.
	 */
	onAddProperty?: () => void;

	/**
	 * Add a resource above the card or below it.
	 * @param placement Where the new resource goes.
	 */
	onInsertResource?: (placement: 'above' | 'below') => void;

	/**
	 * Add a comment above the card.
	 */
	onComment?: () => void;

	/**
	 * Move the resource one place up among the resources of the document.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the resource one place down among the resources of the document.
	 */
	onMoveDown?: () => void;

	/**
	 * Show the resource in a text editor beside the form.
	 */
	onReveal?: () => void;

	/**
	 * Put the IRI of the resource on the clipboard; absent for a blank node.
	 */
	onCopyIri?: () => void;

	/**
	 * Remove the resource with all its statements from the document.
	 */
	onRemove?: () => void;

	/**
	 * Whether the card stands among the blocks of the list, which the menu then offers to move it
	 * among and to add to around it; the header of the form stands apart and offers neither.
	 */
	inBlockList?: boolean;

	/**
	 * The groups of items the menu ends with, as the header of the form adds those of the form.
	 */
	trailingGroups?: readonly (readonly MenuItemData[])[];
}

/**
 * Properties of the {@link ResourceCardMenu} component.
 */
export interface ResourceCardMenuProps {
	/**
	 * The state of the card and what the menu offers.
	 */
	state: ResourceCardMenuState;

	/**
	 * The menu, which a right-click on the card and Shift+F10 in it open as well.
	 */
	control: MenuControl;
}

/**
 * The ⋮ button of the title bar of a card and its menu: Add property, Insert resource above and
 * below and Add comment above; Collapse or Expand and Move up and down; Reveal in Editor and Copy
 * IRI; and Remove resource, each group under a rule and each item with its key.
 * @param props The state of the card and what the menu offers.
 * @returns The button and the menu.
 */
export function ResourceCardMenu({ state, control }: ResourceCardMenuProps): React.JSX.Element {
	return (
		<span className="resource-card-menu">
			<MenuButton control={control} label="More actions" />
			<Menu control={control} label="Actions for the resource" groups={_groupsOf(state)} />
		</span>
	);
}

/**
 * The items of the menu of a card, in groups.
 * @param state The state of the card and what the menu offers.
 * @returns The groups of items.
 */
function _groupsOf(state: ResourceCardMenuState): (readonly MenuItemData[])[] {
	const shortcuts = FormEditorCommandShortcuts;
	const { onAddProperty, onInsertResource, onComment, onMoveUp, onMoveDown, onRemove, inBlockList = true, trailingGroups = [] } = state;
	const placeItems = (items: MenuItemData[]): MenuItemData[] => inBlockList ? items : [];

	return [
		[
			{ label: 'Add property', shortcut: shortcuts.insertPropertyBelow.label, disabled: !onAddProperty, onSelect: () => onAddProperty?.() },
			...placeItems([
				{ label: 'Insert resource above', disabled: !onInsertResource, onSelect: () => onInsertResource?.('above') },
				{ label: 'Insert resource below', disabled: !onInsertResource, onSelect: () => onInsertResource?.('below') },
				{ label: 'Add comment above', shortcut: shortcuts.insertCommentAbove.label, disabled: !onComment, onSelect: () => onComment?.() }
			])
		],
		[
			state.expanded
				? { label: 'Collapse', shortcut: shortcuts.collapseCard.label, disabled: !state.onToggle, onSelect: () => state.onToggle?.() }
				: { label: 'Expand', shortcut: shortcuts.expandCard.label, disabled: !state.onToggle, onSelect: () => state.onToggle?.() },
			...(state.onExpandNested ? [{ label: 'Expand All', onSelect: state.onExpandNested }] : []),
			...(state.onCollapseNested ? [{ label: 'Collapse All', onSelect: state.onCollapseNested }] : []),
			...placeItems([
				{ label: 'Move up', shortcut: shortcuts.moveUp.label, disabled: !onMoveUp, onSelect: () => onMoveUp?.() },
				{ label: 'Move down', shortcut: shortcuts.moveDown.label, disabled: !onMoveDown, onSelect: () => onMoveDown?.() }
			])
		],
		[
			...(state.onReveal ? [{ label: 'Reveal in Editor', onSelect: state.onReveal }] : []),
			...(state.onCopyIri ? [{ label: 'Copy IRI', shortcut: state.prefixedName, onSelect: state.onCopyIri }] : [])
		],
		[{ label: 'Remove resource', shortcut: shortcuts.remove.label, disabled: !onRemove, onSelect: () => onRemove?.() }],
		...trailingGroups
	];
}
