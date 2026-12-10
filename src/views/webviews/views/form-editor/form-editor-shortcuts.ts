import { KeyboardShortcut } from '@src/views/webviews/utilities/keyboard-shortcut';
import { FormEditorCommand } from './form-editor-command';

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
 * Code. The package manifest binds the same keys.
 */
export const FormEditorCommandShortcuts: Readonly<Record<FormEditorCommand, KeyboardShortcut>> = {
	insertPropertyBelow: new KeyboardShortcut('enter'),
	insertPropertyAbove: new KeyboardShortcut('enter', { shift: true }),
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
