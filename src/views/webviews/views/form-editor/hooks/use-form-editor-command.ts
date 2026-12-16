import { RefObject, useEffect, useRef } from 'react';
import { FormEditorCommand } from '../form-editor-command';

/**
 * The event a command of the form editor is handed to the element with the focus by: it bubbles up
 * from there, as a key would, to the row, comment, card or list that acts on it.
 */
export const FORM_EDITOR_COMMAND_EVENT = 'form-editor-command';

/**
 * Acts on a command of the form editor that reached an element.
 * @param command The command.
 * @param target The element that had the focus when the command was run.
 * @returns `true` when the command was acted on, which keeps it from the elements around.
 */
export type FormEditorCommandHandler = (command: FormEditorCommand, target: Element) => boolean;

/**
 * Run a command of the form editor on the element with the focus, or on another element.
 * @param command The command.
 * @param target The element the command starts from; the one with the focus by default.
 * @returns Whether an element acted on the command.
 */
export function runFormEditorCommand(command: FormEditorCommand, target: Element | null = document.activeElement): boolean {
	if (!target) {
		return false;
	}

	const event = new CustomEvent<FormEditorCommand>(FORM_EDITOR_COMMAND_EVENT, { bubbles: true, cancelable: true, detail: command });

	target.dispatchEvent(event);

	return event.defaultPrevented;
}

/**
 * Act on the commands of the form editor that reach an element from the element with the focus,
 * where it is in the element. A command acted on goes no further.
 * @param ref Holds the element.
 * @param handler Acts on a command; absent where the element acts on none.
 */
export function useFormEditorCommand(ref: RefObject<HTMLElement | null>, handler: FormEditorCommandHandler | undefined): void {
	const handlerRef = useRef(handler);
	const handles = handler !== undefined;

	handlerRef.current = handler;

	useEffect(() => {
		const element = ref.current;

		if (!element || !handles) {
			return;
		}

		const listener = (event: Event): void => {
			const command = (event as CustomEvent<FormEditorCommand>).detail;

			if (event.target instanceof Element && handlerRef.current?.(command, event.target)) {
				event.preventDefault();
				event.stopPropagation();
			}
		};

		element.addEventListener(FORM_EDITOR_COMMAND_EVENT, listener);

		return () => element.removeEventListener(FORM_EDITOR_COMMAND_EVENT, listener);
	}, [ref, handles]);
}
