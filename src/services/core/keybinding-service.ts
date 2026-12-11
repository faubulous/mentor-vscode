import * as vscode from 'vscode';
import { parse } from 'jsonc-parser';
import { IKeybindingService } from './keybinding-service.interface';
import { KeybindingEntry, KeybindingPlatform, KeybindingResolver } from './keybinding-resolver';

/**
 * The name of the file VS Code keeps the keybindings of the user in.
 */
const KEYBINDINGS_FILE = 'keybindings.json';

/**
 * Reads the keys that run commands from the keybindings this extension contributes and those the
 * user wrote in `keybindings.json`, and watches that file for changes. VS Code offers no API for
 * the keys it binds, so the file is read where the extension host can reach it: not in a remote
 * window, whose user files are on the client.
 */
export class KeybindingService implements IKeybindingService, vscode.Disposable {
	private readonly _onDidChange = new vscode.EventEmitter<void>();

	private readonly _subscriptions: vscode.Disposable[] = [this._onDidChange];

	/**
	 * Fires when the user changed their keybindings.
	 */
	readonly onDidChange = this._onDidChange.event;

	/**
	 * Create the service and watch the keybindings of the user.
	 * @param _context The context of the extension, whose storage locates the user's files.
	 */
	constructor(private readonly _context: vscode.ExtensionContext) {
		if (this._canReadUserFiles()) {
			for (const folder of this._userFolders()) {
				this._watch(folder);
			}
		}
	}

	/**
	 * The keys that run commands.
	 * @param commandIds The identifiers of the commands.
	 * @returns By command, the key as VS Code writes it, or `null` where no key runs it; empty where
	 * the keybindings of the user cannot be read.
	 */
	async getKeybindings(commandIds: readonly string[]): Promise<Record<string, string | null>> {
		if (!this._canReadUserFiles()) {
			return {};
		}

		const resolver = new KeybindingResolver(this._contributedKeybindings(), await this._readUserKeybindings(), _currentPlatform());
		const keybindings: Record<string, string | null> = {};

		for (const commandId of commandIds) {
			keybindings[commandId] = resolver.resolve(commandId);
		}

		return keybindings;
	}

	/**
	 * Stop watching the keybindings of the user.
	 */
	dispose(): void {
		for (const subscription of this._subscriptions) {
			subscription.dispose();
		}
	}

	/**
	 * Whether the extension host runs where the user's files are.
	 * @returns `false` in a remote window.
	 */
	private _canReadUserFiles(): boolean {
		return !vscode.env.remoteName;
	}

	/**
	 * The keybindings this extension contributes in its manifest.
	 * @returns The keybindings.
	 */
	private _contributedKeybindings(): KeybindingEntry[] {
		const keybindings = this._context.extension?.packageJSON?.contributes?.keybindings;

		return Array.isArray(keybindings) ? keybindings : [];
	}

	/**
	 * The folders that may hold the user's `keybindings.json`: the one of the active profile, then
	 * the one of the default profile, whose keybindings a profile uses when it has none of its own.
	 * @returns The folders, most specific first.
	 */
	private _userFolders(): vscode.Uri[] {
		// The global storage of an extension lies in `User/globalStorage/<extension>`, or in
		// `User/profiles/<profile>/globalStorage/<extension>` while a profile is active.
		const profileFolder = vscode.Uri.joinPath(this._context.globalStorageUri, '..', '..');
		const parentFolder = vscode.Uri.joinPath(profileFolder, '..');

		if (parentFolder.path.endsWith('/profiles')) {
			return [profileFolder, vscode.Uri.joinPath(parentFolder, '..')];
		}

		return [profileFolder];
	}

	/**
	 * Read the entries of the user's `keybindings.json`.
	 * @returns The entries in the order written, or none where the file is missing or unreadable.
	 */
	private async _readUserKeybindings(): Promise<KeybindingEntry[]> {
		for (const folder of this._userFolders()) {
			const text = await _readText(vscode.Uri.joinPath(folder, KEYBINDINGS_FILE));

			if (text !== undefined) {
				const entries = parse(text, [], { allowTrailingComma: true });

				return Array.isArray(entries) ? entries.filter(_isEntry) : [];
			}
		}

		return [];
	}

	/**
	 * Fire {@link onDidChange} whenever the `keybindings.json` in a folder changes.
	 * @param folder The folder.
	 */
	private _watch(folder: vscode.Uri): void {
		const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, KEYBINDINGS_FILE));
		const fire = () => this._onDidChange.fire();

		this._subscriptions.push(
			watcher,
			watcher.onDidCreate(fire),
			watcher.onDidChange(fire),
			watcher.onDidDelete(fire)
		);
	}
}

/**
 * Read a file as text.
 * @param uri The file.
 * @returns The text, or `undefined` where the file cannot be read.
 */
async function _readText(uri: vscode.Uri): Promise<string | undefined> {
	try {
		return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
	} catch {
		return undefined;
	}
}

/**
 * Whether a value parsed from `keybindings.json` is a keybinding.
 * @param value The value.
 * @returns `true` for an object.
 */
function _isEntry(value: unknown): value is KeybindingEntry {
	return typeof value === 'object' && value !== null;
}

/**
 * The platform the extension host runs on, whose keys VS Code binds.
 * @returns The platform.
 */
function _currentPlatform(): KeybindingPlatform {
	const platform = typeof process !== 'undefined' && typeof process.platform === 'string'
		? process.platform
		: globalThis.navigator?.userAgent ?? '';

	if (/darwin|mac/i.test(platform)) {
		return 'mac';
	}

	return /win/i.test(platform) ? 'win' : 'linux';
}
