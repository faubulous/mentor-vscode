import { KeyboardShortcut } from '@src/views/webviews/utilities/keyboard-shortcut';
import { FormEditorCommand, FormEditorKeyedCommand } from './form-editor-command';

/**
 * The keyboard shortcuts the form editor handles itself.
 */
export const FormEditorShortcuts = {
	/**
	 * Find: opens the find of the form.
	 */
	Find: new KeyboardShortcut('f')
};

/**
 * The default keys of the commands of the form editor, which VS Code binds and the menus and key
 * hints show. A row is treated as a line of text, so the keys are those of the line commands of VS
 * Code. The package manifest binds the same keys. The commands that switch the view have none.
 */
export const FormEditorCommandShortcuts: Readonly<Record<FormEditorKeyedCommand, KeyboardShortcut>> = {
	insertBelow: new KeyboardShortcut('enter'),
	insertAbove: new KeyboardShortcut('enter', { shift: true }),
	insertPropertyAfterField: new KeyboardShortcut('enter', { primary: false, alt: true }),
	insertCommentAbove: new KeyboardShortcut('/'),
	moveUp: new KeyboardShortcut('arrowup', { primary: false, shift: true }),
	moveDown: new KeyboardShortcut('arrowdown', { primary: false, shift: true }),
	focusPreviousRow: new KeyboardShortcut('arrowup'),
	focusNextRow: new KeyboardShortcut('arrowdown'),
	focusBeforeNestedCard: new KeyboardShortcut('arrowup', { shift: true }),
	focusAfterNestedCard: new KeyboardShortcut('arrowdown', { shift: true }),
	focusPreviousCell: new KeyboardShortcut('arrowleft'),
	focusNextCell: new KeyboardShortcut('arrowright'),
	focusPreviousCard: new KeyboardShortcut('arrowup', { alt: true }),
	focusNextCard: new KeyboardShortcut('arrowdown', { alt: true }),
	collapseCard: new KeyboardShortcut('[', { shift: true }),
	expandCard: new KeyboardShortcut(']', { shift: true }),
	remove: new KeyboardShortcut('k', { shift: true }),
	renameProperty: new KeyboardShortcut('f2', { primary: false }),
	openMenu: new KeyboardShortcut('f10', { primary: false, shift: true }),
	openAnnotationPicker: new KeyboardShortcut('.')
};

/**
 * The keys of a value box the menu of a value shows: the clipboard, as in a text input, and the keys
 * that remove the value before the caret and the one after it.
 */
export const ValueBoxShortcuts = {
	/**
	 * Cut the selected values.
	 */
	cut: new KeyboardShortcut('x'),

	/**
	 * Copy the selected values.
	 */
	copy: new KeyboardShortcut('c'),

	/**
	 * Paste values at the caret.
	 */
	paste: new KeyboardShortcut('v'),

	/**
	 * Remove the value before the caret.
	 */
	removeBefore: new KeyboardShortcut('backspace', { primary: false }),

	/**
	 * Remove the value after the caret.
	 */
	removeAfter: new KeyboardShortcut('delete', { primary: false })
};

/**
 * The default key of a command of the form editor.
 * @param command The command.
 * @returns The key, or `undefined` for a command no key runs by default.
 */
export function getDefaultShortcut(command: FormEditorCommand): KeyboardShortcut | undefined {
	return command in FormEditorCommandShortcuts ? FormEditorCommandShortcuts[command as FormEditorKeyedCommand] : undefined;
}
