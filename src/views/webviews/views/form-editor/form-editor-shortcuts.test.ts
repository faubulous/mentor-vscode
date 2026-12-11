import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { FORM_EDITOR_COMMANDS, FORM_EDITOR_FOCUSED_CONTEXT, FORM_EDITOR_VIEW_COMMANDS, getFormEditorCommandId } from './form-editor-command';
import { getDefaultShortcut } from './form-editor-shortcuts';

/**
 * A keybinding the package manifest contributes.
 */
interface Keybinding {
	/**
	 * The command it runs.
	 */
	command: string;

	/**
	 * The key off macOS.
	 */
	key: string;

	/**
	 * The key on macOS, where it differs.
	 */
	mac?: string;

	/**
	 * Where it applies.
	 */
	when?: string;
}

/**
 * The package manifest of the extension.
 */
const MANIFEST = JSON.parse(readFileSync(join(__dirname, '../../../../../package.json'), 'utf8')) as {
	contributes: { commands: { command: string }[]; keybindings: Keybinding[]; menus: { commandPalette: { command: string; when?: string }[] } };
};

describe('FormEditorCommandShortcuts', () => {
	it('binds every command of the form editor in the manifest to the key its menus show, while a form has the focus', () => {
		for (const command of FORM_EDITOR_COMMANDS) {
			const id = getFormEditorCommandId(command);
			const binding = MANIFEST.contributes.keybindings.find(candidate => candidate.command === id);
			const shortcut = getDefaultShortcut(command);

			expect(MANIFEST.contributes.commands.some(candidate => candidate.command === id), id).toBe(true);
			expect(MANIFEST.contributes.menus.commandPalette.find(candidate => candidate.command === id)?.when, id).toBe("activeCustomEditorId == 'mentor.formEditor'");

			if (shortcut) {
				expect(binding?.key, id).toBe(shortcut.keybindingOn(false));
				expect(binding?.mac ?? binding?.key, id).toBe(shortcut.keybindingOn(true));
				expect(binding?.when, id).toBe(FORM_EDITOR_FOCUSED_CONTEXT);
			} else {
				expect(binding, id).toBeUndefined();
			}
		}
	});

	it('binds no key to the commands that switch the view', () => {
		for (const command of FORM_EDITOR_VIEW_COMMANDS) {
			expect(getDefaultShortcut(command), command).toBeUndefined();
		}
	});
});
