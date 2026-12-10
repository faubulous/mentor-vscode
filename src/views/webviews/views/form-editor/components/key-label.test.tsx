// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { KeyLabel } from './key-label';

/**
 * Render a key label.
 * @param keys The label of the keys.
 * @returns The texts of its symbols, and its whole text.
 */
function renderLabel(keys: string): { symbols: string[]; text: string | null } {
	const { container } = render(<KeyLabel className="status-line-key" keys={keys} />);
	const label = container.querySelector('.status-line-key')!;

	return { symbols: Array.from(label.querySelectorAll('.key-label-symbol'), symbol => symbol.textContent ?? ''), text: label.textContent };
}

describe('KeyLabel', () => {
	it('sets the arrows of a key apart, keeping the text of the key', () => {
		expect(renderLabel('Shift+↑↓')).toEqual({ symbols: ['↑↓'], text: 'Shift+↑↓' });
		expect(renderLabel('Ctrl+← / Ctrl+→')).toEqual({ symbols: ['←', '→'], text: 'Ctrl+← / Ctrl+→' });
	});

	it('sets the modifiers of macOS apart', () => {
		expect(renderLabel('⌘⇧K')).toEqual({ symbols: ['⌘⇧'], text: '⌘⇧K' });
	});

	it('sets nothing apart in a key without symbols', () => {
		expect(renderLabel('Ctrl+Shift+K')).toEqual({ symbols: [], text: 'Ctrl+Shift+K' });
	});
});
