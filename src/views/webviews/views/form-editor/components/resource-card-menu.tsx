import { MenuControl } from '../hooks/use-menu';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { ContextMenuTarget } from '../state/context-menu-target';
import { Menu } from './menu';
import { useKeyLabels } from '../state/form-editor-context';

/**
 * Properties of the {@link ResourceCardMenu} component.
 */
export interface ResourceCardMenuProps {
	/**
	 * The card, and what the commands of its menu do with it.
	 */
	target: ContextMenuTarget;

	/**
	 * The menu, which a right-click on the card and Shift+F10 on its expander open.
	 */
	control: MenuControl;
}

/**
 * The context menu of a card: the commands of the card in the order of every menu, each group under
 * a rule and each item with its key. A card has no button of its own for it.
 * @param props The card and its menu.
 * @returns The menu.
 */
export function ResourceCardMenu({ target, control }: ResourceCardMenuProps): React.JSX.Element {
	const keyLabels = useKeyLabels();

	return <Menu control={control} label="Actions for the resource" groups={getContextMenuGroups(target, keyLabels)} />;
}
