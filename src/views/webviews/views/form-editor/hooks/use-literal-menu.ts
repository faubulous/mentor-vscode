import { RefObject } from 'react';
import { ContextMenuActions, ContextMenuTarget } from '../state/context-menu-target';
import { useFormEditorContext } from '../state/form-editor-context';
import { useFormEditorCommand } from './use-form-editor-command';
import { MenuControl, useMenu } from './use-menu';

/**
 * The commands of the menu of a literal that its row takes: those that reach beyond its field.
 */
export type LiteralMenuActions = Pick<ContextMenuActions, 'revealInEditor' | 'cut' | 'copy' | 'remove'>;

/**
 * The context menu of a literal field and what it acts on.
 */
export interface LiteralMenu {
	/**
	 * The menu.
	 */
	control: MenuControl;

	/**
	 * What the menu acts on: the literal.
	 */
	target: ContextMenuTarget;
}

/**
 * Keep the context menu of a literal field, which a right-click on the field, its text included,
 * and Shift+F10 open: Cut, Copy, Reveal in Editor and Remove of the value as its row gives them,
 * and Paste, which puts the text on the clipboard into the text of the field where its caret
 * stands, as pasting into a text field does.
 * @param fieldRef Holds the field.
 * @param inputRef Holds the text area of the field.
 * @param plainText Whether the text is edited in the text area rather than as formatted text, which
 * takes pasted text by its own keys only.
 * @param actions The commands the row takes.
 * @param onInput Called with the text of the field after a paste.
 * @returns The menu.
 */
export function useLiteralMenu(fieldRef: RefObject<HTMLElement | null>, inputRef: RefObject<HTMLTextAreaElement | null>, plainText: boolean, actions: LiteralMenuActions, onInput: (text: string) => void): LiteralMenu {
	const control = useMenu({ textFieldsIn: '.literal-field' });
	const { clipboard } = useFormEditorContext();

	useFormEditorCommand(fieldRef, (command, target) => {
		const field = fieldRef.current;

		if (command !== 'openMenu' || !field || target.closest('.literal-field') !== field) {
			return false;
		}

		control.openBelow(field);

		return true;
	});

	const paste = clipboard && plainText ? (): void => {
		void clipboard.readText().then(text => _insertText(inputRef.current, text, onInput));
	} : undefined;

	return { control, target: { kind: 'literal', actions: { ...actions, paste } } };
}

/**
 * Put text into a text area in place of its selection, the caret after it.
 * @param input The text area.
 * @param text The text.
 * @param onInput Called with the text of the area afterwards, which the area shows once it renders.
 */
function _insertText(input: HTMLTextAreaElement | null, text: string, onInput: (text: string) => void): void {
	if (!input || text === '') {
		return;
	}

	const { selectionStart, selectionEnd, value } = input;
	const caret = selectionStart + text.length;

	onInput(value.slice(0, selectionStart) + text + value.slice(selectionEnd));
	input.focus();
	requestAnimationFrame(() => input.setSelectionRange(caret, caret));
}
