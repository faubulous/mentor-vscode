import { FormEditorCommand } from '../form-editor-command';
import { KeyLabels } from './key-labels';
import { StatusLineFocus } from './status-line-focus';
import { StatusLineHint } from './status-line-hint';

/**
 * A hint as the table of hints holds it: a fixed key, the commands of the form whose keys it shows,
 * or a word alone.
 */
interface HintSource {
	/**
	 * A key no binding changes, such as Enter on a chevron.
	 */
	keys?: string;

	/**
	 * The commands of the form whose keys the hint shows: one, or two that go up and down.
	 */
	commands?: readonly FormEditorCommand[];

	/**
	 * What the key does, or what to do.
	 */
	text: string;
}

/**
 * The arrows two commands that go both ways are written with after the keys they share.
 */
const ARROWS = ['↑', '↓', '←', '→'];

/**
 * The hints of the status line by what has the focus, most important first, so that the line
 * drops them from the end where it runs out of room.
 */
const HINTS: Readonly<Record<StatusLineFocus, readonly HintSource[]>> = {
	cardChevron: [
		{ keys: 'Enter', text: 'Edit' },
		{ keys: '↑↓', text: 'Next block' },
		{ keys: 'Space', text: 'Expand or Collapse' },
		{ commands: ['openMenu'], text: 'Menu' },
		{ commands: ['insertBelow'], text: 'Insert below' },
		{ commands: ['moveUp', 'moveDown'], text: 'Move card' }
	],
	nestedCardChevron: [
		{ keys: 'Enter', text: 'Edit' },
		{ keys: 'Esc', text: 'Back to card' },
		{ keys: 'Space', text: 'Expand or Collapse' },
		{ commands: ['openMenu'], text: 'Menu' },
		{ commands: ['focusBeforeNestedCard', 'focusAfterNestedCard'], text: 'Leave nested card' }
	],
	predicate: [
		{ commands: ['focusNextCell'], text: 'Value' },
		{ commands: ['openMenu'], text: 'Menu' },
		{ commands: ['insertBelow'], text: 'Row below' },
		{ commands: ['moveUp', 'moveDown'], text: 'Move row' }
	],
	inferredPredicate: [
		{ commands: ['focusNextCell'], text: 'Value' },
		{ commands: ['openMenu'], text: 'Menu' }
	],
	valueBox: [
		{ keys: '←→', text: 'Move caret' },
		{ commands: ['openMenu'], text: 'Menu' },
		{ commands: ['focusPreviousCell'], text: 'Property' },
		{ commands: ['renameProperty'], text: 'Rename property' }
	],
	literal: [
		{ keys: 'Enter', text: 'Done' },
		{ keys: 'Esc', text: 'Back to card' },
		{ keys: 'Shift+Enter', text: 'New line' },
		{ commands: ['focusPreviousCell'], text: 'Property' },
		{ commands: ['openMenu'], text: 'Menu' },
		{ commands: ['renameProperty'], text: 'Rename property' }
	],
	markdownLiteral: [
		{ commands: ['insertBelow'], text: 'Done' },
		{ keys: 'Esc', text: 'Back to card' },
		{ keys: 'Shift+Enter', text: 'Done, next field' },
		{ commands: ['focusPreviousCell'], text: 'Property' },
		{ commands: ['openMenu'], text: 'Menu' }
	],
	addProperty: [
		{ text: 'Type to add a property' },
		{ commands: ['focusPreviousRow'], text: 'Back' }
	],
	newRow: [
		{ text: 'Type a property name' },
		{ keys: 'Esc', text: 'Give up' }
	],
	insertionPoint: [
		{ keys: 'Enter', text: 'Insert…' },
		{ commands: ['focusPreviousRow', 'focusNextRow'], text: 'Move on' }
	],
	headerControl: [
		{ commands: ['focusNextRow'], text: 'Enter view' }
	],
	sectionList: [
		{ keys: '←→', text: 'Switch section' },
		{ commands: ['focusNextRow'], text: 'Enter section' }
	],
	namespace: [
		{ commands: ['focusPreviousRow', 'focusNextRow'], text: 'Next row' },
		{ commands: ['focusPreviousCell', 'focusNextCell'], text: 'Next cell' }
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
 * Get the key hints of the status line for what has the focus, with the keys VS Code binds the
 * commands of the form to. A hint of a command no key runs is left out.
 * @param focus What has the focus; `undefined` where it is on something without hints.
 * @param keys The labels of the keys of the commands of the form.
 * @returns The hints, most important first.
 */
export function getStatusLineHints(focus: StatusLineFocus | undefined, keys: KeyLabels): StatusLineHint[] {
	if (!focus) {
		return [];
	}

	return HINTS[focus].flatMap(({ commands, ...hint }) => {
		if (!commands) {
			return [hint];
		}

		const label = _labelOf(commands.map(command => keys.of(command)));

		return label ? [{ keys: label, text: hint.text }] : [];
	});
}

/**
 * Write the keys of one command, or of two that go both ways: once with both arrows, as
 * `Shift+↑↓`, where they differ only in their arrow, else one after the other.
 * @param labels The labels of the keys, `undefined` for a command no key runs.
 * @returns The label, or `undefined` where no key runs any of the commands.
 */
function _labelOf(labels: readonly (string | undefined)[]): string | undefined {
	const bound = labels.filter((label): label is string => label !== undefined);

	if (bound.length === 2 && _differInArrowOnly(bound[0], bound[1])) {
		return `${bound[0]}${bound[1].slice(-1)}`;
	}

	return bound.length > 0 ? bound.join(' / ') : undefined;
}

/**
 * Indicate whether two keys are the same but for the arrow they end in.
 * @param first The first key.
 * @param second The second key.
 * @returns `true` where they differ only in their last character, an arrow in both.
 */
function _differInArrowOnly(first: string, second: string): boolean {
	return first.slice(0, -1) === second.slice(0, -1) && ARROWS.includes(first.slice(-1)) && ARROWS.includes(second.slice(-1));
}
