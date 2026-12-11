// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleArrowKey } from './arrow-key-navigation';

/**
 * The commands that reached the page, by the event of the form editor that runs them.
 */
let commands: string[] = [];

/**
 * Takes every command of the form editor that reaches the page, as the list of a card does.
 * @param event The event of the command.
 */
const takeCommand = (event: Event): void => {
	commands.push((event as CustomEvent<string>).detail);
	event.preventDefault();
};

/**
 * Put an element on the page, with the focus.
 * @param html The markup of the element.
 * @returns The element.
 */
function focusedElement(html: string): HTMLElement {
	document.body.innerHTML = html;
	document.addEventListener('form-editor-command', takeCommand);

	const element = document.body.querySelector<HTMLElement>('[data-target]')!;

	element.focus();

	return element;
}

/**
 * Press an arrow on an element, as the form editor hands it the key.
 * @param target The element.
 * @param key The arrow.
 * @param init The modifiers.
 * @returns The event, and whether the arrow moved the focus.
 */
function press(target: HTMLElement, key: string, init: KeyboardEventInit = {}): { event: KeyboardEvent; moved: boolean } {
	const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });

	target.dispatchEvent(event);

	return { event, moved: handleArrowKey(event) };
}

describe('handleArrowKey', () => {
	afterEach(() => {
		document.removeEventListener('form-editor-command', takeCommand);
		document.body.innerHTML = '';
		commands = [];
	});

	it('runs the commands that move between the rows and the cells from an element without a caret', () => {
		const button = focusedElement('<button data-target>Chevron</button>');

		for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
			const { event, moved } = press(button, key);

			expect(moved).toBe(true);
			expect(event.defaultPrevented).toBe(true);
		}

		expect(commands).toEqual(['focusPreviousRow', 'focusNextRow', 'focusPreviousCell', 'focusNextCell']);
	});

	it('leaves an arrow with a modifier, one an element acted on, and one in a menu alone', () => {
		const button = focusedElement('<button data-target>Chevron</button><div role="menu"><button>Item</button></div>');
		const item = document.querySelector<HTMLElement>('[role="menu"] button')!;

		expect(press(button, 'ArrowDown', { ctrlKey: true }).moved).toBe(false);
		expect(press(button, 'ArrowDown', { shiftKey: true }).moved).toBe(false);
		expect(press(item, 'ArrowDown').moved).toBe(false);

		button.addEventListener('keydown', event => event.preventDefault(), { once: true });

		expect(press(button, 'ArrowDown').moved).toBe(false);
		expect(commands).toEqual([]);
	});

	it('moves from an input by ← only at the start of its text and by → only at its end, and always by ↑ and ↓', () => {
		const input = focusedElement('<input data-target value="Value">') as HTMLInputElement;

		input.setSelectionRange(2, 2);

		expect(press(input, 'ArrowLeft').moved).toBe(false);
		expect(press(input, 'ArrowRight').moved).toBe(false);
		expect(press(input, 'ArrowUp').moved).toBe(true);

		input.setSelectionRange(0, 0);

		expect(press(input, 'ArrowLeft').moved).toBe(true);

		input.setSelectionRange(0, 5);

		expect(press(input, 'ArrowRight').moved).toBe(false);

		input.setSelectionRange(5, 5);

		expect(press(input, 'ArrowRight').moved).toBe(true);
		expect(commands).toEqual(['focusPreviousRow', 'focusPreviousCell', 'focusNextCell']);
	});

	it('moves by ↑ and ↓ from a text area without a copy of its text only from its first and its last line', () => {
		const area = focusedElement('<textarea data-target>one\ntwo</textarea>') as HTMLTextAreaElement;

		area.setSelectionRange(5, 5);

		expect(press(area, 'ArrowUp').moved).toBe(false);
		expect(press(area, 'ArrowDown').moved).toBe(true);

		area.setSelectionRange(1, 1);

		expect(press(area, 'ArrowUp').moved).toBe(true);
		expect(press(area, 'ArrowDown').moved).toBe(false);
		expect(commands).toEqual(['focusNextRow', 'focusPreviousRow']);
	});

	it('keeps the arrow where no element acts on the command', () => {
		const button = focusedElement('<button data-target>Chevron</button>');

		document.removeEventListener('form-editor-command', takeCommand);

		const listener = vi.fn();

		document.addEventListener('form-editor-command', listener);

		const { event, moved } = press(button, 'ArrowDown');

		document.removeEventListener('form-editor-command', listener);

		expect(listener).toHaveBeenCalledOnce();
		expect(moved).toBe(false);
		expect(event.defaultPrevented).toBe(false);
	});
});
