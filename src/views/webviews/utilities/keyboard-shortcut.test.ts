import { describe, expect, it } from 'vitest';
import { KeyboardShortcut, ShortcutKeyEvent, getKeybindingLabel } from './keyboard-shortcut';

/**
 * A key event of the key given, with no modifier held unless given.
 * @param key The key.
 * @param modifiers The modifiers held.
 * @returns The event.
 */
function keyOf(key: string, modifiers: Partial<ShortcutKeyEvent> = {}): ShortcutKeyEvent {
	return { key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...modifiers };
}

describe('KeyboardShortcut', () => {
	it('takes Ctrl and exactly the modifiers it asks for off macOS, in either case of the key', () => {
		const shortcut = new KeyboardShortcut('k', { shift: true }, false);

		expect(shortcut.matches(keyOf('K', { ctrlKey: true, shiftKey: true }))).toBe(true);
		expect(shortcut.matches(keyOf('k', { ctrlKey: true, shiftKey: true }))).toBe(true);
		expect(shortcut.matches(keyOf('k', { ctrlKey: true }))).toBe(false);
		expect(shortcut.matches(keyOf('k', { ctrlKey: true, shiftKey: true, altKey: true }))).toBe(false);
		expect(shortcut.matches(keyOf('k', { metaKey: true, shiftKey: true }))).toBe(false);
		expect(shortcut.matches(keyOf('j', { ctrlKey: true, shiftKey: true }))).toBe(false);
	});

	it('takes Cmd for Ctrl on macOS', () => {
		const shortcut = new KeyboardShortcut('f', {}, true);

		expect(shortcut.matches(keyOf('f', { metaKey: true }))).toBe(true);
		expect(shortcut.matches(keyOf('f', { ctrlKey: true }))).toBe(false);
	});

	it('writes the shortcut as VS Code writes it on each platform', () => {
		expect(new KeyboardShortcut('k', { shift: true }, false).label).toBe('Ctrl+Shift+K');
		expect(new KeyboardShortcut('k', { shift: true, alt: true }, false).label).toBe('Ctrl+Shift+Alt+K');
		expect(new KeyboardShortcut('k', { shift: true }, true).label).toBe('⇧⌘K');
		expect(new KeyboardShortcut('k', { shift: true, alt: true }, true).label).toBe('⌥⇧⌘K');
	});

	it('takes a key without Ctrl where the shortcut takes none, and no Ctrl then', () => {
		const shortcut = new KeyboardShortcut('arrowup', { primary: false, alt: true }, false);

		expect(shortcut.matches(keyOf('ArrowUp', { altKey: true }))).toBe(true);
		expect(shortcut.matches(keyOf('ArrowUp', { altKey: true, ctrlKey: true }))).toBe(false);
	});

	it('writes the names of keys as VS Code writes them in a menu and in a keybinding', () => {
		expect(new KeyboardShortcut('arrowup', { primary: false, alt: true }, false).label).toBe('Alt+↑');
		expect(new KeyboardShortcut('arrowup', { primary: false, alt: true }, true).label).toBe('⌥↑');
		expect(new KeyboardShortcut('enter', { shift: true }, false).label).toBe('Ctrl+Shift+Enter');
		expect(new KeyboardShortcut('f2', { primary: false }, false).label).toBe('F2');
		expect(new KeyboardShortcut('arrowdown', { alt: true }, false).keybinding).toBe('ctrl+alt+down');
		expect(new KeyboardShortcut('[', { shift: true }, true).keybinding).toBe('cmd+shift+[');
	});
});

describe('getKeybindingLabel', () => {
	it('writes a keybinding of VS Code as its menus do, its modifiers in the order of the platform', () => {
		expect(getKeybindingLabel('shift+ctrl+k', false)).toBe('Ctrl+Shift+K');
		expect(getKeybindingLabel('cmd+shift+k', true)).toBe('⇧⌘K');
		expect(getKeybindingLabel('ctrl+alt+up', true)).toBe('⌃⌥↑');
		expect(getKeybindingLabel('meta+escape', false)).toBe('Meta+Escape');
	});

	it('writes chords one after the other, and a key that is a plus sign', () => {
		expect(getKeybindingLabel('ctrl+k ctrl+c', false)).toBe('Ctrl+K Ctrl+C');
		expect(getKeybindingLabel('ctrl++', false)).toBe('Ctrl++');
	});
});
