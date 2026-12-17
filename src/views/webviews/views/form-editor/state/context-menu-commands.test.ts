import { describe, expect, it } from 'vitest';
import { FormEditorCommandShortcuts, ValueBoxShortcuts } from '../form-editor-shortcuts';
import { CONTEXT_MENU_COMMANDS, ContextMenuCommand } from './context-menu-command';
import { getContextMenuGroups } from './context-menu-commands';
import { KeyLabels } from './key-labels';
import { ContextMenuTarget, ContextMenuTargetKind } from './context-menu-target';

/**
 * A target of a kind offering the given commands.
 * @param kind The kind of target.
 * @param commands The commands it offers.
 * @param other The rest of the target.
 * @returns The target.
 */
function targetOf(kind: ContextMenuTargetKind, commands: readonly ContextMenuCommand[], other: Partial<ContextMenuTarget> = {}): ContextMenuTarget {
	return { kind, actions: Object.fromEntries(commands.map(command => [command, () => undefined])), ...other };
}

/**
 * The labels of the items of a menu, in groups.
 * @param target The target of the menu.
 * @returns The labels.
 */
function labelsOf(target: ContextMenuTarget): string[][] {
	return getContextMenuGroups(target, KeyLabels.DEFAULT).map(group => group.map(item => item.label));
}

describe('getContextMenuGroups', () => {
	it('shows the commands of a card in the fixed order of groups, the inserts asking for a choice and Reveal in Editor and Open in Browser above Remove', () => {
		expect(labelsOf(targetOf('card', [...CONTEXT_MENU_COMMANDS].reverse(), { expanded: true }))).toEqual([
			['Go to Definition'],
			['Collapse', 'Expand All', 'Collapse All'],
			['Insert Above…', 'Insert Below…', 'Insert Resource', 'Insert Blank Node', 'Insert Comment', 'Move Up', 'Move Down'],
			['Cut', 'Copy', 'Paste', 'Copy IRI'],
			['Reveal in Editor', 'Open in Browser'],
			['Remove']
		]);
	});

	it('leaves out what a target cannot do, and keeps only what reads an inferred target', () => {
		expect(labelsOf(targetOf('row', ['revealInEditor', 'insertBelow', 'remove']))).toEqual([[], [], ['Insert Below'], [], ['Reveal in Editor'], ['Remove']]);
		expect(labelsOf(targetOf('value', ['revealInEditor', 'goToDefinition', 'cut', 'copy', 'copyIri', 'remove'], { inferred: true }))).toEqual([['Go to Definition'], [], [], ['Copy', 'Copy IRI'], ['Reveal in Editor'], []]);
	});

	it('shows the keys of the keyboard of the form, and only where it defines one', () => {
		const keysOf = (target: ContextMenuTarget): (string | undefined)[] => getContextMenuGroups(target, KeyLabels.DEFAULT).flat().map(item => item.shortcut);
		const shortcuts = FormEditorCommandShortcuts;

		expect(keysOf(targetOf('row', ['revealInEditor', 'insertAbove', 'moveUp', 'copy', 'remove']))).toEqual([shortcuts.insertAbove.label, shortcuts.moveUp.label, undefined, undefined, shortcuts.remove.label]);
		expect(keysOf(targetOf('card', ['toggle', 'insertAbove', 'revealInEditor'], { expanded: false }))).toEqual([shortcuts.expandCard.label, shortcuts.insertAbove.label, undefined]);
		expect(keysOf(targetOf('value', ['cut', 'remove'], { side: 'after' }))).toEqual([ValueBoxShortcuts.cut.label, ValueBoxShortcuts.removeAfter.label]);
		expect(keysOf(targetOf('value', ['remove'], { side: 'before' }))).toEqual([ValueBoxShortcuts.removeBefore.label]);
		expect(keysOf(targetOf('literal', ['remove']))).toEqual([undefined]);
	});
});
