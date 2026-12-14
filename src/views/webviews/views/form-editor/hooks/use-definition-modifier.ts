import { useEffect } from 'react';
import { IS_MAC } from '@src/views/webviews/utilities/keyboard-shortcut';
import { DefinitionModifier } from '../form-editor-command';

/**
 * The attribute the form carries while the modifier of Go to Definition is held, which underlines
 * the name under the pointer and shows the hand over it.
 */
const HELD_ATTRIBUTE = 'data-definition-modifier';

/**
 * The state of the modifier keys of an event.
 */
type ModifierState = Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey'>;

/**
 * Whether the modifier of Go to Definition is held during an event: Ctrl, ⌘ on macOS, or Alt where
 * the setting of the cursors moved it there.
 * @param event The event.
 * @param modifier The modifier.
 * @param onMac Whether the webview runs on macOS.
 * @returns `true` while it is held.
 */
export function isDefinitionModifierHeld(event: ModifierState, modifier: DefinitionModifier = 'ctrlCmd', onMac: boolean = IS_MAC): boolean {
	if (modifier === 'alt') {
		return event.altKey;
	}

	return onMac ? event.metaKey : event.ctrlKey;
}

/**
 * Mark the form while the modifier of Go to Definition is held, as pressing it, releasing it and
 * moving the pointer tell, and clear the mark at once when the view loses the focus.
 * @param root The element of the form.
 * @param modifier The modifier.
 */
export function useDefinitionModifier(root: HTMLElement | null, modifier: DefinitionModifier | undefined): void {
	useEffect(() => {
		if (!root) {
			return;
		}

		const view = root.ownerDocument.defaultView;
		const update = (event: KeyboardEvent | MouseEvent): void => {
			root.toggleAttribute(HELD_ATTRIBUTE, isDefinitionModifierHeld(event, modifier));
		};
		const clear = (): void => root.removeAttribute(HELD_ATTRIBUTE);

		root.ownerDocument.addEventListener('keydown', update, true);
		root.ownerDocument.addEventListener('keyup', update, true);
		root.ownerDocument.addEventListener('mousemove', update, true);
		view?.addEventListener('blur', clear);

		return () => {
			root.ownerDocument.removeEventListener('keydown', update, true);
			root.ownerDocument.removeEventListener('keyup', update, true);
			root.ownerDocument.removeEventListener('mousemove', update, true);
			view?.removeEventListener('blur', clear);
			clear();
		};
	}, [root, modifier]);
}
