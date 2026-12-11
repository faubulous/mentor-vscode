// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { useState } from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { renderWebview } from '@src/utilities/mocks/webview-test-utils';
import { runFormEditorCommand } from './use-form-editor-command';
import { KEYBOARD_MODE_ATTRIBUTE, useKeyboardMode } from './use-keyboard-mode';

/**
 * A form with one button, which keeps track of whether the keyboard is in use.
 * @returns The form.
 */
function Form(): React.JSX.Element {
	const [root, setRoot] = useState<HTMLElement | null>(null);

	useKeyboardMode(root);

	return (
		<div ref={setRoot} data-testid="form">
			<button type="button">Chevron</button>
		</div>
	);
}

/**
 * Render the form.
 * @returns The element of the form and its button.
 */
function renderForm(): { form: HTMLElement; button: HTMLElement } {
	renderWebview(<Form />);

	return { form: screen.getByTestId('form'), button: screen.getByRole('button') };
}

describe('useKeyboardMode', () => {
	it('turns the keyboard mode on by a key that moves the focus, and off by a press of the pointer', () => {
		const { form, button } = renderForm();

		expect(form.hasAttribute(KEYBOARD_MODE_ATTRIBUTE)).toBe(false);

		fireEvent.keyDown(button, { key: 'Tab' });

		expect(form.hasAttribute(KEYBOARD_MODE_ATTRIBUTE)).toBe(true);

		fireEvent.pointerDown(button);

		expect(form.hasAttribute(KEYBOARD_MODE_ATTRIBUTE)).toBe(false);
	});

	it('leaves the mode as it is on a key that only types', () => {
		const { form, button } = renderForm();

		fireEvent.keyDown(button, { key: 'a' });

		expect(form.hasAttribute(KEYBOARD_MODE_ATTRIBUTE)).toBe(false);
	});

	it('turns the keyboard mode on by a command of the form, as VS Code hands over its keybindings', () => {
		const { form, button } = renderForm();

		runFormEditorCommand('focusNextRow', button);

		expect(form.hasAttribute(KEYBOARD_MODE_ATTRIBUTE)).toBe(true);
	});
});
