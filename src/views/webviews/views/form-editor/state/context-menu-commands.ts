import { ValueBoxShortcuts } from '../form-editor-shortcuts';
import { FormEditorCommand } from '../form-editor-command';
import { MenuItemData } from '../components/menu';
import { CONTEXT_MENU_COMMANDS, ContextMenuCommand } from './context-menu-command';
import { ContextMenuTarget, ContextMenuTargetKind } from './context-menu-target';
import { KeyLabels } from './key-labels';

/**
 * How a command of the context menus shows.
 */
interface ContextMenuCommandData {
	/**
	 * The group of the command, which a rule separates from the next.
	 */
	group: 'navigation' | 'folding' | 'insert' | 'clipboard' | 'reveal' | 'remove';

	/**
	 * The name of the command on a target.
	 * @param target The target.
	 * @returns The name.
	 */
	label: (target: ContextMenuTarget) => string;

	/**
	 * The key that does the same on a target, where the keyboard of the form defines one.
	 * @param target The target.
	 * @param keys The labels of the keys of the commands of the form, as VS Code binds them.
	 * @returns The label of the key, or `undefined` where none does.
	 */
	shortcut?: (target: ContextMenuTarget, keys: KeyLabels) => string | undefined;
}

/**
 * The targets that are values in a box or a field, where the keys of a text input apply.
 */
const VALUE_KINDS: readonly ContextMenuTargetKind[] = ['value', 'literal', 'valueBox'];

/**
 * The targets the keys of rows and cards act on.
 */
const STRUCTURE_KINDS: readonly ContextMenuTargetKind[] = ['card', 'nestedCard', 'row'];

/**
 * The commands an inferred target keeps, as it only reads.
 */
const READING_COMMANDS: readonly ContextMenuCommand[] = ['revealInEditor', 'openInBrowser', 'goToDefinition', 'copy', 'copyIri'];

/**
 * The key of a command of the form where the target is one of the given kinds, as VS Code binds it.
 * @param kinds The kinds of target the key acts on.
 * @param command The command of the form the key runs.
 * @returns Gives the key of a target.
 */
function _commandKeyOn(kinds: readonly ContextMenuTargetKind[], command: FormEditorCommand): (target: ContextMenuTarget, keys: KeyLabels) => string | undefined {
	return (target, keys) => kinds.includes(target.kind) ? keys.of(command) : undefined;
}

/**
 * The key of a text input where the target is one of the given kinds, which no binding changes.
 * @param kinds The kinds of target the key acts on.
 * @param label The label of the key.
 * @returns Gives the key of a target.
 */
function _keyOn(kinds: readonly ContextMenuTargetKind[], label: string): (target: ContextMenuTarget) => string | undefined {
	return target => kinds.includes(target.kind) ? label : undefined;
}

/**
 * The name of a command, the same on every target.
 * @param label The name.
 * @returns Gives the name of a target.
 */
function _named(label: string): (target: ContextMenuTarget) => string {
	return () => label;
}

/**
 * The commands of the context menus: their group, their name and their key. A card asks which
 * kind of block to insert, so its Insert commands end in an ellipsis; a row inserts an empty row at
 * once. A value removes by the key of the side of the caret it stands on.
 */
export const ContextMenuCommands: Readonly<Record<ContextMenuCommand, ContextMenuCommandData>> = {
	revealInEditor: { group: 'reveal', label: _named('Reveal in Editor') },
	openInBrowser: { group: 'reveal', label: _named('Open in Browser') },
	goToDefinition: { group: 'navigation', label: _named('Go to Definition') },
	toggle: {
		group: 'folding',
		label: target => target.expanded ? 'Collapse' : 'Expand',
		shortcut: (target, keys) => ['header', 'card', 'nestedCard'].includes(target.kind) ? keys.of(target.expanded ? 'collapseCard' : 'expandCard') : undefined
	},
	expandAll: { group: 'folding', label: _named('Expand All') },
	collapseAll: { group: 'folding', label: _named('Collapse All') },
	insertAbove: {
		group: 'insert',
		label: target => target.kind === 'card' ? 'Insert Above…' : 'Insert Above',
		shortcut: _commandKeyOn(['row', 'card'], 'insertAbove')
	},
	insertBelow: {
		group: 'insert',
		label: target => target.kind === 'card' ? 'Insert Below…' : 'Insert Below',
		shortcut: _commandKeyOn(['row', 'card'], 'insertBelow')
	},
	insertResource: { group: 'insert', label: _named('Insert Resource') },
	insertBlankNode: { group: 'insert', label: _named('Insert Blank Node') },
	insertComment: { group: 'insert', label: _named('Insert Comment') },
	moveUp: { group: 'insert', label: _named('Move Up'), shortcut: _commandKeyOn(STRUCTURE_KINDS, 'moveUp') },
	moveDown: { group: 'insert', label: _named('Move Down'), shortcut: _commandKeyOn(STRUCTURE_KINDS, 'moveDown') },
	cut: { group: 'clipboard', label: _named('Cut'), shortcut: _keyOn(VALUE_KINDS, ValueBoxShortcuts.cut.label) },
	copy: { group: 'clipboard', label: _named('Copy'), shortcut: _keyOn(VALUE_KINDS, ValueBoxShortcuts.copy.label) },
	paste: { group: 'clipboard', label: _named('Paste'), shortcut: _keyOn(VALUE_KINDS, ValueBoxShortcuts.paste.label) },
	copyIri: { group: 'clipboard', label: _named('Copy IRI') },
	remove: {
		group: 'remove',
		label: _named('Remove'),
		shortcut: (target, keys) => {
			if (target.kind === 'value') {
				return (target.side === 'after' ? ValueBoxShortcuts.removeAfter : ValueBoxShortcuts.removeBefore).label;
			}

			return STRUCTURE_KINDS.includes(target.kind) ? keys.of('remove') : undefined;
		}
	}
};

/**
 * The groups of commands, in the order every menu shows them: Reveal in Editor and Open in Browser,
 * which leave the form, come last but for Remove.
 */
const GROUPS: readonly ContextMenuCommandData['group'][] = ['navigation', 'folding', 'insert', 'clipboard', 'reveal', 'remove'];

/**
 * The items of the context menu of a target, in groups in the order every menu shows them. A
 * command the target cannot do is left out, not dimmed, and an inferred target keeps only the
 * commands that read it. The keys shown are those VS Code binds the commands of the form to.
 * @param target The target.
 * @param keys The labels of the keys of the commands of the form.
 * @returns The groups of items; a group without items is empty.
 */
export function getContextMenuGroups(target: ContextMenuTarget, keys: KeyLabels): MenuItemData[][] {
	const offered = CONTEXT_MENU_COMMANDS.filter(command => target.actions[command] !== undefined && (!target.inferred || READING_COMMANDS.includes(command)));

	return GROUPS.map(group => offered.filter(command => ContextMenuCommands[command].group === group).map(command => ({
		label: ContextMenuCommands[command].label(target),
		shortcut: ContextMenuCommands[command].shortcut?.(target, keys),
		onSelect: () => target.actions[command]?.()
	})));
}
