import * as vscode from 'vscode';

/**
 * Reads the keys that run commands as VS Code binds them, which the user may have bound anew.
 */
export interface IKeybindingService {
	/**
	 * Fires when the user changed their keybindings.
	 */
	readonly onDidChange: vscode.Event<void>;

	/**
	 * The keys that run commands.
	 * @param commandIds The identifiers of the commands.
	 * @returns By command, the key as VS Code writes it, or `null` where no key runs it; empty where
	 * the keybindings of the user cannot be read, as in a remote window.
	 */
	getKeybindings(commandIds: readonly string[]): Promise<Record<string, string | null>>;
}
