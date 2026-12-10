import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));
import * as vscode from 'vscode';
import { KeybindingService } from './keybinding-service';

const COMMAND = 'mentor.command.formEditor.remove';

const USER_FOLDER = '/home/user/.config/Code/User';

/**
 * The text of the files the service may read, by path.
 */
let files: Map<string, string>;

/**
 * The listeners of the watchers the service created, by the folder watched.
 */
let watchers: Map<string, () => void>;

/**
 * Create the service for an extension whose global storage lies in a folder of the user.
 * @param userFolder The folder of the user's settings, of the default profile or a profile.
 * @returns The service.
 */
function createService(userFolder: string = USER_FOLDER): KeybindingService {
	const context = {
		globalStorageUri: vscode.Uri.file(`${userFolder}/globalStorage/faubulous.mentor`),
		extension: { packageJSON: { contributes: { keybindings: [{ command: COMMAND, key: 'ctrl+shift+k', mac: 'cmd+shift+k', win: 'ctrl+shift+k' }] } } }
	} as unknown as vscode.ExtensionContext;

	return new KeybindingService(context);
}

describe('KeybindingService', () => {
	beforeEach(() => {
		files = new Map();
		watchers = new Map();

		vi.spyOn(vscode.workspace.fs, 'readFile').mockImplementation(async (uri: vscode.Uri) => {
			const text = files.get(uri.path);

			if (text === undefined) {
				throw new Error('file not found');
			}

			return new TextEncoder().encode(text);
		});

		vi.spyOn(vscode.workspace, 'createFileSystemWatcher').mockImplementation(((pattern: vscode.RelativePattern) => {
			const listen = (listener: () => void) => {
				watchers.set((pattern.baseUri ?? (pattern as any).base).path, listener);

				return { dispose: () => { } };
			};

			return { onDidCreate: listen, onDidChange: listen, onDidDelete: listen, dispose: () => { } };
		}) as never);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		(vscode.env as any).remoteName = undefined;
	});

	it('resolves the contributed keys where the user has no keybindings', async () => {
		const keybindings = await createService().getKeybindings([COMMAND]);

		expect(keybindings[COMMAND]).toMatch(/shift\+k$/);
	});

	it('resolves the keys the user binds in keybindings.json, which may hold comments', async () => {
		files.set(`${USER_FOLDER}/keybindings.json`, `// Place your key bindings in this file.
[
	{ "key": "alt+delete", "command": "${COMMAND}" }, // trailing comma follows
]`);

		expect(await createService().getKeybindings([COMMAND])).toEqual({ [COMMAND]: 'alt+delete' });
	});

	it('reads the keybindings of the default profile for a profile that has none of its own', async () => {
		files.set(`${USER_FOLDER}/keybindings.json`, `[{ "key": "alt+delete", "command": "${COMMAND}" }]`);

		expect(await createService(`${USER_FOLDER}/profiles/1a2b3c`).getKeybindings([COMMAND])).toEqual({ [COMMAND]: 'alt+delete' });

		files.set(`${USER_FOLDER}/profiles/1a2b3c/keybindings.json`, `[{ "key": "alt+k", "command": "${COMMAND}" }]`);

		expect(await createService(`${USER_FOLDER}/profiles/1a2b3c`).getKeybindings([COMMAND])).toEqual({ [COMMAND]: 'alt+k' });
	});

	it('resolves no keys in a remote window, whose user files are on the client', async () => {
		(vscode.env as any).remoteName = 'ssh-remote';

		expect(await createService().getKeybindings([COMMAND])).toEqual({});
	});

	it('fires when the keybindings of the user change', () => {
		const service = createService();
		const listener = vi.fn();

		service.onDidChange(listener);
		watchers.get(USER_FOLDER)?.();

		expect(listener).toHaveBeenCalledOnce();
	});
});
