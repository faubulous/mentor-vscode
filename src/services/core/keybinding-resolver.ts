/**
 * An entry of keybindings as an extension contributes it or as the user writes it in
 * `keybindings.json`. A command prefixed with `-` removes a binding of the command.
 */
export interface KeybindingEntry {
	/**
	 * The command the key runs, or removes a binding of when prefixed with `-`.
	 */
	command?: string;

	/**
	 * The key, such as `ctrl+shift+k`, or chords separated by a space.
	 */
	key?: string;

	/**
	 * The key on macOS, where it differs.
	 */
	mac?: string;

	/**
	 * The key on Linux, where it differs.
	 */
	linux?: string;

	/**
	 * The key on Windows, where it differs.
	 */
	win?: string;
}

/**
 * The platform whose keys are resolved.
 */
export type KeybindingPlatform = 'mac' | 'linux' | 'win';

/**
 * The modifiers in the order VS Code writes them.
 */
const MODIFIER_ORDER = ['ctrl', 'shift', 'alt', 'meta'];

/**
 * The names VS Code accepts for the same modifier.
 */
const MODIFIER_SYNONYMS: Record<string, string> = {
	option: 'alt',
	cmd: 'meta',
	win: 'meta'
};

/**
 * Resolves the key that runs a command, as VS Code binds it: the key an extension contributes,
 * then the keys the user adds and removes in `keybindings.json`, of which the last one counts.
 */
export class KeybindingResolver {
	/**
	 * Create a resolver.
	 * @param _defaults The keybindings the extension contributes.
	 * @param _userEntries The entries of the user's `keybindings.json`, in the order written.
	 * @param _platform The platform whose keys of the contributed keybindings apply.
	 */
	constructor(
		private readonly _defaults: readonly KeybindingEntry[],
		private readonly _userEntries: readonly KeybindingEntry[],
		private readonly _platform: KeybindingPlatform
	) { }

	/**
	 * The key that runs a command.
	 * @param commandId The identifier of the command.
	 * @returns The key as VS Code writes it, or `null` where no key runs the command.
	 */
	resolve(commandId: string): string | null {
		let keys = this._defaults
			.filter(entry => entry.command === commandId)
			.map(entry => this._keyOf(entry))
			.filter((key): key is string => key !== undefined);

		for (const entry of this._userEntries) {
			if (entry.command === commandId && entry.key) {
				keys.push(entry.key);
			} else if (entry.command === `-${commandId}`) {
				keys = this._withoutKey(keys, entry.key);
			}
		}

		return keys.length > 0 ? keys[keys.length - 1] : null;
	}

	/**
	 * The key of a contributed keybinding on the platform.
	 * @param entry The keybinding.
	 * @returns The key, or `undefined` where the entry has none.
	 */
	private _keyOf(entry: KeybindingEntry): string | undefined {
		return entry[this._platform] ?? entry.key;
	}

	/**
	 * The keys left after a removal: the ones that differ from the key removed, or none where the
	 * removal names no key.
	 * @param keys The keys bound.
	 * @param removedKey The key removed.
	 * @returns The keys left.
	 */
	private _withoutKey(keys: string[], removedKey: string | undefined): string[] {
		if (!removedKey) {
			return [];
		}

		const removed = KeybindingResolver.normalize(removedKey);

		return keys.filter(key => KeybindingResolver.normalize(key) !== removed);
	}

	/**
	 * Write a key the same way however it was written: in lower case, with the modifiers named
	 * and ordered as VS Code writes them.
	 * @param key The key, such as `Shift+Ctrl+K`, or chords separated by a space.
	 * @returns The key, such as `ctrl+shift+k`.
	 */
	static normalize(key: string): string {
		return key.trim().toLowerCase().split(/\s+/).map(chord => KeybindingResolver._normalizeChord(chord)).join(' ');
	}

	/**
	 * Write one chord of a key with its modifiers named and ordered as VS Code writes them.
	 * @param chord The chord, such as `shift+ctrl+k`.
	 * @returns The chord, such as `ctrl+shift+k`.
	 */
	private static _normalizeChord(chord: string): string {
		const parts = chord.split(/\+(?!$)/).map(part => MODIFIER_SYNONYMS[part] ?? part);
		const modifiers = MODIFIER_ORDER.filter(modifier => parts.slice(0, -1).includes(modifier));

		return [...modifiers, parts[parts.length - 1]].join('+');
	}
}
