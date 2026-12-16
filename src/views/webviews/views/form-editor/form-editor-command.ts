/**
 * The commands of the form editor that act on what has the focus in the form: the structure of a
 * card and the way between rows and cards. VS Code binds their keys, so they are listed in Keyboard
 * Shortcuts and the Command Palette and can be bound anew; the host passes each to the webview of
 * the form that has the focus. Free of imports from 'vscode'.
 */
export const FORM_EDITOR_COMMANDS = [
	'insertBelow',
	'insertAbove',
	'insertPropertyAfterField',
	'insertCommentAbove',
	'moveUp',
	'moveDown',
	'focusPreviousRow',
	'focusNextRow',
	'focusBeforeNestedCard',
	'focusAfterNestedCard',
	'focusPreviousCell',
	'focusNextCell',
	'focusPreviousCard',
	'focusNextCard',
	'collapseCard',
	'expandCard',
	'remove',
	'renameProperty',
	'openMenu',
	'openAnnotationPicker',
	'showContent',
	'showDocumentSettings'
] as const;

/**
 * A command of the form editor.
 */
export type FormEditorCommand = (typeof FORM_EDITOR_COMMANDS)[number];

/**
 * The commands that switch the view the tabs of the header show, which no key runs until the user
 * binds one.
 */
export const FORM_EDITOR_VIEW_COMMANDS = ['showContent', 'showDocumentSettings'] as const satisfies readonly FormEditorCommand[];

/**
 * A command of the form editor that a key runs by default.
 */
export type FormEditorKeyedCommand = Exclude<FormEditorCommand, (typeof FORM_EDITOR_VIEW_COMMANDS)[number]>;

/**
 * The keys of the commands of the form editor as VS Code binds them, which the host reads from the
 * keybindings of the user: by command, its key as VS Code writes it, or `null` where no key runs it.
 */
export type FormEditorKeybindings = Partial<Record<FormEditorCommand, string | null>>;

/**
 * The modifier a click on a name goes to its definition with, as in the text editors of VS Code:
 * Ctrl (⌘ on macOS), or Alt where `editor.multiCursorModifier` gives Ctrl to adding cursors.
 */
export type DefinitionModifier = 'ctrlCmd' | 'alt';

/**
 * The context key VS Code holds while a form editor has the focus, which the keybindings of the
 * commands are scoped to.
 */
export const FORM_EDITOR_FOCUSED_CONTEXT = 'mentor.formEditor.focused';

/**
 * The identifier VS Code knows a command of the form editor by.
 * @param command The command.
 * @returns The identifier, such as `mentor.command.formEditor.insertBelow`.
 */
export function getFormEditorCommandId(command: FormEditorCommand): string {
	return `mentor.command.formEditor.${command}`;
}
