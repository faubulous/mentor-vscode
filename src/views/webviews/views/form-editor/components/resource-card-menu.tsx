import { MenuControl } from '../hooks/use-menu';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { ContextMenuTarget } from '../state/context-menu-target';
import { Menu, MenuItemData } from './menu';
import { MenuButton } from './menu-button';
import { useKeyLabels } from '../state/form-editor-context';

/**
 * Properties of the {@link ResourceCardMenu} component.
 */
export interface ResourceCardMenuProps {
	/**
	 * The card or the header of the form, and what the commands of its menu do with it.
	 */
	target: ContextMenuTarget;

	/**
	 * The groups of items the menu ends with, as the header of the form adds those of the form.
	 */
	trailingGroups?: readonly (readonly MenuItemData[])[];

	/**
	 * The menu, which a right-click on the card and Shift+F10 in it open as well.
	 */
	control: MenuControl;
}

/**
 * The ⋮ button of the title bar of a card and its context menu, the commands of the card in the
 * order of every menu, each group under a rule and each item with its key.
 * @param props The card and its menu.
 * @returns The button and the menu.
 */
export function ResourceCardMenu({ target, trailingGroups = [], control }: ResourceCardMenuProps): React.JSX.Element {
	const keyLabels = useKeyLabels();
	return (
		<span className="resource-card-menu">
			<MenuButton control={control} label="More actions" />
			<Menu control={control} label="Actions for the resource" groups={[...getContextMenuGroups(target, keyLabels), ...trailingGroups]} />
		</span>
	);
}
