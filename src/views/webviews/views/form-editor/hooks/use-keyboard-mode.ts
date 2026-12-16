import { useEffect } from 'react';
import { FORM_EDITOR_COMMAND_EVENT } from './use-form-editor-command';

/**
 * The attribute the form takes while the keyboard is in use, which the focus outlines are drawn
 * under. It is no class, as the classes of the form are React's to set.
 */
export const KEYBOARD_MODE_ATTRIBUTE = 'data-keyboard';

/**
 * The keys that move the focus or act on what has it, which tell that the keyboard is in use.
 */
const NAVIGATION_KEYS = new Set(['Tab', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape']);

/**
 * Keep track of whether the form is used with the keyboard or the pointer, so the focus outline is
 * drawn only while the keyboard is in use: a key that moves the focus or acts on it, or a command
 * of the form, which VS Code hands over for its keybindings, turns the outlines on; any press of
 * the pointer turns them off. The focus a click puts on a chevron, so that the keyboard can take
 * over from there, shows no outline then. The browser's own guess, `:focus-visible`, draws one on
 * an element focused by script after a click, which is why the mode is kept here.
 * @param root The element of the form, which takes the attribute while the keyboard is in use.
 */
export function useKeyboardMode(root: HTMLElement | null): void {
	useEffect(() => {
		if (!root) {
			return;
		}

		const handleKeyDown = (event: KeyboardEvent): void => {
			if (NAVIGATION_KEYS.has(event.key)) {
				root.setAttribute(KEYBOARD_MODE_ATTRIBUTE, '');
			}
		};

		const handleCommand = (): void => {
			root.setAttribute(KEYBOARD_MODE_ATTRIBUTE, '');
		};

		const handlePointerDown = (): void => {
			root.removeAttribute(KEYBOARD_MODE_ATTRIBUTE);
		};

		root.addEventListener('keydown', handleKeyDown, true);
		root.addEventListener(FORM_EDITOR_COMMAND_EVENT, handleCommand, true);
		root.addEventListener('pointerdown', handlePointerDown, true);

		return () => {
			root.removeEventListener('keydown', handleKeyDown, true);
			root.removeEventListener(FORM_EDITOR_COMMAND_EVENT, handleCommand, true);
			root.removeEventListener('pointerdown', handlePointerDown, true);
		};
	}, [root]);
}
