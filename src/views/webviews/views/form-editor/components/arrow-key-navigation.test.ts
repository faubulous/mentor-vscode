// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleArrowKey, handleMoveKey } from './arrow-key-navigation';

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

	it('runs the commands that move between the blocks by ↑ and ↓ on the chevron of a card of the list and on a comment at rest, and those of the cells by ← and →', () => {
		for (const html of [
			'<div class="form-block is-resource"><article class="resource-card"><button class="resource-card-chevron" data-target>Chevron</button></article></div>',
			'<div class="form-block is-comment"><div class="comment-body" tabindex="0" data-target>A comment</div></div>'
		]) {
			const target = focusedElement(html);

			for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
				press(target, key);
			}

			expect(commands).toEqual(['focusPreviousCard', 'focusNextCard', 'focusPreviousCell', 'focusNextCell']);
			commands = [];
		}
	});

	it('walks the rows by ↑ and ↓ on the chevron of a nested card, which stands for no block', () => {
		const target = focusedElement('<div class="form-block is-resource"><article class="resource-card"><div class="resource-card is-nested"><button class="card-expander nested-card-chevron" data-target>Chevron</button></div></article></div>');

		press(target, 'ArrowUp');
		press(target, 'ArrowDown');

		expect(commands).toEqual(['focusPreviousRow', 'focusNextRow']);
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

describe('handleMoveKey', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	/**
	 * Press a key on an element, as the form editor hands it the key.
	 * @param target The element.
	 * @param init The key and its modifiers.
	 * @returns The event, and whether the key was kept from the text.
	 */
	const pressOn = (target: HTMLElement, init: KeyboardEventInit): { event: KeyboardEvent; kept: boolean } => {
		const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });

		target.dispatchEvent(event);

		return { event, kept: handleMoveKey(event) };
	};

	it('keeps Alt+↑ and Alt+↓ from moving the caret in a row, where they move the row, and leaves Shift+↑ and Shift+↓ to the selection of text', () => {
		document.body.innerHTML = '<div class="statement-list"><div class="statement-line"><textarea data-target></textarea></div></div>';

		const field = document.querySelector<HTMLElement>('[data-target]')!;

		for (const key of ['ArrowUp', 'ArrowDown']) {
			const { event, kept } = pressOn(field, { key, altKey: true });

			expect(kept).toBe(true);
			expect(event.defaultPrevented).toBe(true);
		}

		expect(pressOn(field, { key: 'ArrowUp' }).kept).toBe(false);
		expect(pressOn(field, { key: 'ArrowUp', shiftKey: true }).kept).toBe(false);
		expect(pressOn(field, { key: 'ArrowUp', altKey: true, ctrlKey: true }).kept).toBe(false);
		expect(pressOn(field, { key: 'ArrowLeft', altKey: true }).kept).toBe(false);
	});

	it('leaves Alt+↑ and Alt+↓ to the menus and to what moves nothing, as the find of the form', () => {
		document.body.innerHTML = '<div class="statement-list"><div role="menu"><button data-target>Item</button></div></div><div class="search-toolbar"><input id="find"></div>';

		expect(pressOn(document.querySelector<HTMLElement>('[data-target]')!, { key: 'ArrowDown', altKey: true }).kept).toBe(false);
		expect(pressOn(document.getElementById('find')!, { key: 'ArrowDown', altKey: true }).event.defaultPrevented).toBe(false);
	});
});
