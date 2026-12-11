import { ContextMenuCommand } from './context-menu-command';

/**
 * What a context menu acts on: the innermost thing under the pointer or holding the focus.
 */
export type ContextMenuTargetKind = 'header' | 'card' | 'nestedCard' | 'row' | 'value' | 'literal' | 'valueBox' | 'gap' | 'addProperty';

/**
 * The target of a context menu and what its commands do with it.
 */
export interface ContextMenuTarget {
	/**
	 * What the target is, which names some commands and the keys they show.
	 */
	kind: ContextMenuTargetKind;

	/**
	 * Whether the target is expanded, which names the item that toggles it.
	 */
	expanded?: boolean;

	/**
	 * Whether the target is inferred, which keeps only the commands that read it.
	 */
	inferred?: boolean;

	/**
	 * Where a value stands to the caret of its box, which names the key that removes it.
	 */
	side?: 'before' | 'after';

	/**
	 * What the commands do with the target; a command without an action is left out of the menu.
	 */
	actions: Partial<Record<ContextMenuCommand, () => void>>;
}

/**
 * What the commands of a context menu do with its target, by command.
 */
export type ContextMenuActions = ContextMenuTarget['actions'];
