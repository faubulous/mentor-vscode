import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { FORM_EDITOR_COMMANDS, FORM_EDITOR_FOCUSED_CONTEXT, getFormEditorCommandId } from './form-editor-command';
import { FormEditorCommandShortcuts } from './form-editor-shortcuts';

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

			expect(MANIFEST.contributes.commands.some(candidate => candidate.command === id), id).toBe(true);
			expect(binding?.key, id).toBe(FormEditorCommandShortcuts[command].keybindingOn(false));
			expect(binding?.mac ?? binding?.key, id).toBe(FormEditorCommandShortcuts[command].keybindingOn(true));
			expect(binding?.when, id).toBe(FORM_EDITOR_FOCUSED_CONTEXT);
			expect(MANIFEST.contributes.menus.commandPalette.find(candidate => candidate.command === id)?.when, id).toBe("activeCustomEditorId == 'mentor.formEditor'");
		}
	});
});
