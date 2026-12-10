import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { FormEditorCommand } from '../form-editor-command';
import { StatusLineFocus } from './status-line-focus';
import { StatusLineHint } from './status-line-hint';

/**
 * The hints of the status line by what has the focus, most important first, so that the line
 * drops them from the end where it runs out of room.
 */
const HINTS: Readonly<Record<StatusLineFocus, readonly StatusLineHint[]>> = {
	cardChevron: [
		{ keys: 'Enter', text: 'Expand or Collapse' },
		_hintOf('openMenu', 'Menu'),
		_pairHintOf('focusPreviousCard', 'focusNextCard', 'Jump to card'),
		_pairHintOf('moveUp', 'moveDown', 'Move card')
	],
	nestedCardChevron: [
		{ keys: 'Enter', text: 'Expand or Collapse' },
		_hintOf('openMenu', 'Menu'),
		_pairHintOf('focusBeforeNestedCard', 'focusAfterNestedCard', 'Leave nested card')
	],
	headerChevron: [
		_hintOf('focusNextRow', 'To the terms'),
		_hintOf('openMenu', 'Menu')
	],
	predicate: [
		_hintOf('focusNextCell', 'Value'),
		_hintOf('openMenu', 'Menu'),
		_hintOf('insertPropertyBelow', 'Row below'),
		_pairHintOf('moveUp', 'moveDown', 'Move row')
	],
	inferredPredicate: [
		_hintOf('focusNextCell', 'Value'),
		_hintOf('openMenu', 'Menu')
	],
	valueBox: [
		{ keys: '←→', text: 'Move caret' },
		_hintOf('openMenu', 'Menu'),
		_hintOf('focusPreviousCell', 'Property'),
		_hintOf('renameProperty', 'Rename property')
	],
	literal: [
		_hintOf('focusPreviousCell', 'Property'),
		_hintOf('openMenu', 'Menu'),
		_hintOf('renameProperty', 'Rename property'),
		_pairHintOf('focusPreviousRow', 'focusNextRow', 'Next field')
	],
	addProperty: [
		{ text: 'Type to add a property' },
		_hintOf('focusPreviousRow', 'Back')
	],
	newRow: [
		{ text: 'Type a property name' },
		{ keys: 'Esc', text: 'Give up' }
	],
	insertionPoint: [
		{ keys: 'Enter', text: 'Insert…' },
		_pairHintOf('focusPreviousRow', 'focusNextRow', 'Move on')
	],
	menu: [
		{ keys: '↑↓', text: 'Select' },
		{ keys: 'Enter', text: 'Run' },
		{ keys: 'Esc', text: 'Close' }
	],
	none: [
		{ keys: 'Tab', text: 'Focus the view' }
	]
};

/**
 * Get the key hints of the status line for what has the focus.
 * @param focus What has the focus; `undefined` where it is on something without hints.
 * @returns The hints, most important first.
 */
export function getStatusLineHints(focus: StatusLineFocus | undefined): readonly StatusLineHint[] {
	return focus ? HINTS[focus] : [];
}

/**
 * The hint of a command, with its key.
 * @param command The command.
 * @param text What the command does.
 * @returns The hint.
 */
function _hintOf(command: FormEditorCommand, text: string): StatusLineHint {
	return { keys: FormEditorCommandShortcuts[command].label, text };
}

/**
 * The hint of two commands whose keys differ only in their last key, as ↑ and ↓ do, written
 * once with both keys: `Shift+↑↓`.
 * @param first The first command.
 * @param second The second command.
 * @param text What the two commands do.
 * @returns The hint.
 */
function _pairHintOf(first: FormEditorCommand, second: FormEditorCommand, text: string): StatusLineHint {
	const firstLabel = FormEditorCommandShortcuts[first].label;
	const secondLabel = FormEditorCommandShortcuts[second].label;
	let shared = 0;

	while (shared < firstLabel.length && firstLabel[shared] === secondLabel[shared]) {
		shared++;
	}

	return { keys: `${firstLabel}${secondLabel.slice(shared)}`, text };
}
