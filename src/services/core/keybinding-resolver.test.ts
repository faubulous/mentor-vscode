import { describe, expect, it } from 'vitest';
import { KeybindingEntry, KeybindingPlatform, KeybindingResolver } from './keybinding-resolver';

const COMMAND = 'mentor.command.formEditor.remove';

const DEFAULTS: KeybindingEntry[] = [
	{ command: COMMAND, key: 'ctrl+shift+k', mac: 'cmd+shift+k' },
	{ command: 'mentor.command.formEditor.moveUp', key: 'shift+up' }
];

/**
 * Resolve the key of the command under test.
 * @param userEntries The entries of the user's `keybindings.json`.
 * @param platform The platform.
 * @returns The key.
 */
function resolve(userEntries: KeybindingEntry[], platform: KeybindingPlatform = 'linux'): string | null {
	return new KeybindingResolver(DEFAULTS, userEntries, platform).resolve(COMMAND);
}

describe('KeybindingResolver', () => {
	it('resolves the contributed key of the platform', () => {
		expect(resolve([])).toBe('ctrl+shift+k');
		expect(resolve([], 'mac')).toBe('cmd+shift+k');
	});

	it('resolves the last key the user adds', () => {
		expect(resolve([{ command: COMMAND, key: 'alt+delete' }, { command: COMMAND, key: 'alt+k' }])).toBe('alt+k');
	});

	it('falls back to the keys left when the user removes one, however its modifiers are written', () => {
		const userEntries = [
			{ command: COMMAND, key: 'alt+k' },
			{ command: `-${COMMAND}`, key: 'Alt+K' }
		];

		expect(resolve(userEntries)).toBe('ctrl+shift+k');
		expect(resolve([{ command: `-${COMMAND}`, key: 'shift+ctrl+k' }])).toBeNull();
	});

	it('removes every key when the user removes the command without naming a key', () => {
		expect(resolve([{ command: COMMAND, key: 'alt+k' }, { command: `-${COMMAND}` }])).toBeNull();
	});

	it('keeps the keys the user binds after a removal', () => {
		expect(resolve([{ command: `-${COMMAND}` }, { command: COMMAND, key: 'alt+k' }])).toBe('alt+k');
	});

	it('resolves no key for a command that has none', () => {
		expect(new KeybindingResolver(DEFAULTS, [], 'linux').resolve('mentor.command.unbound')).toBeNull();
	});

	it('writes the modifiers of a key in the order and with the names VS Code uses', () => {
		expect(KeybindingResolver.normalize('Shift+Cmd+K')).toBe('shift+meta+k');
		expect(KeybindingResolver.normalize('option+ctrl+up ctrl+k')).toBe('ctrl+alt+up ctrl+k');
		expect(KeybindingResolver.normalize('ctrl++')).toBe('ctrl++');
	});
});
