import { getKeybindingLabel } from '@src/views/webviews/utilities/keyboard-shortcut';
import { FormEditorCommand, FormEditorKeybindings } from '../form-editor-command';
import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';

/**
 * The labels of the keys of the commands of the form editor, as the menus and the status line show
 * them: the keys VS Code binds, which the user may have bound anew, and the default keys of the
 * commands the host has not told yet.
 */
export class KeyLabels {
	/**
	 * The labels of the default keys, until the host tells the keys of the user.
	 */
	static readonly DEFAULT = new KeyLabels({});

	/**
	 * Create the labels.
	 * @param _keybindings The keybindings of the commands the host told.
	 * @param _onMac Whether the labels are written for macOS; the platform of the webview by default.
	 */
	constructor(
		private readonly _keybindings: FormEditorKeybindings,
		private readonly _onMac?: boolean
	) { }

	/**
	 * The label of the key of a command.
	 * @param command The command.
	 * @returns The label, or `undefined` where no key runs the command.
	 */
	of(command: FormEditorCommand): string | undefined {
		const keybinding = this._keybindings[command];

		if (keybinding === null) {
			return undefined;
		}

		return keybinding === undefined ? FormEditorCommandShortcuts[command].label : getKeybindingLabel(keybinding, this._onMac);
	}
}
