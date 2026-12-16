/**
 * A key event as a shortcut reads it.
 */
export type ShortcutKeyEvent = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

/**
 * The modifiers a shortcut takes.
 */
export interface KeyboardShortcutModifiers {
	/**
	 * Whether Ctrl, or Cmd on macOS, is held; it is unless the shortcut says otherwise.
	 */
	primary?: boolean;

	/**
	 * Whether Shift is held.
	 */
	shift?: boolean;

	/**
	 * Whether Alt, or Option, is held.
	 */
	alt?: boolean;
}

/**
 * Whether the webview runs on macOS, where the shortcuts of VS Code take Cmd for Ctrl.
 */
export const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

/**
 * How a menu shows the keys whose name is not their character, by the name a keybinding of VS Code
 * gives the key.
 */
const KEY_LABELS: Readonly<Record<string, string>> = {
	up: '↑',
	down: '↓',
	left: '←',
	right: '→',
	enter: 'Enter',
	escape: 'Escape',
	tab: 'Tab',
	space: 'Space',
	backspace: 'Backspace',
	delete: 'Delete',
	insert: 'Insert',
	home: 'Home',
	end: 'End',
	pageup: 'PageUp',
	pagedown: 'PageDown'
};

/**
 * How a menu off macOS writes the modifiers of a keybinding.
 */
const MODIFIER_LABELS: Readonly<Record<'ctrl' | 'shift' | 'alt' | 'meta', string>> = {
	ctrl: 'Ctrl',
	shift: 'Shift',
	alt: 'Alt',
	meta: 'Meta'
};

/**
 * Matches a chord of a keybinding of VS Code: its modifiers, each followed by `+`, then its key,
 * which may itself be `+`.
 */
const CHORD_PATTERN = /^((?:(?:ctrl|shift|alt|option|cmd|meta|win)\+)*)(.+)$/;

/**
 * Write a keybinding of VS Code, such as `ctrl+shift+k` or the chords `ctrl+k ctrl+c`, as a menu of
 * VS Code shows it on the platform: `Ctrl+Shift+K`, or `⇧⌘K` on macOS.
 * @param keybinding The keybinding.
 * @param onMac Whether it is written for macOS; the platform of the webview by default.
 * @returns The label.
 */
export function getKeybindingLabel(keybinding: string, onMac: boolean = IS_MAC): string {
	return keybinding.trim().toLowerCase().split(/\s+/).map(chord => _chordLabelOf(chord, onMac)).join(' ');
}

/**
 * Write a chord of a keybinding as a menu shows it.
 * @param chord The chord, in lower case.
 * @param onMac Whether it is written for macOS.
 * @returns The label.
 */
function _chordLabelOf(chord: string, onMac: boolean): string {
	const [, modifierText = '', name = chord] = CHORD_PATTERN.exec(chord) ?? [];
	const modifiers = new Set(modifierText.split('+').filter(Boolean).map(modifier => modifier === 'option' ? 'alt' : modifier === 'win' || modifier === 'cmd' ? 'meta' : modifier));
	const key = KEY_LABELS[name] ?? name.toUpperCase();

	if (onMac) {
		return `${modifiers.has('ctrl') ? '⌃' : ''}${modifiers.has('alt') ? '⌥' : ''}${modifiers.has('shift') ? '⇧' : ''}${modifiers.has('meta') ? '⌘' : ''}${key}`;
	}

	return [...(['ctrl', 'shift', 'alt', 'meta'] as const).filter(modifier => modifiers.has(modifier)).map(modifier => MODIFIER_LABELS[modifier]), key].join('+');
}

/**
 * How a keybinding of VS Code writes the keys whose name is not their character, by the key of the
 * event.
 */
const KEYBINDING_KEYS: Readonly<Record<string, string>> = {
	arrowup: 'up',
	arrowdown: 'down',
	arrowleft: 'left',
	arrowright: 'right'
};

/**
 * A keyboard shortcut of a webview, held as VS Code holds its own: a key with Ctrl, or Cmd on
 * macOS, unless it takes none, and Shift or Alt where the shortcut asks for them. It tells a key
 * event that is the shortcut, writes the shortcut as a menu shows it, and as a keybinding of VS
 * Code writes it.
 */
export class KeyboardShortcut {
	/**
	 * The shortcut as a menu shows it, such as `Ctrl+Shift+K`, or `⇧⌘K` on macOS.
	 */
	readonly label: string;

	/**
	 * The shortcut as a keybinding of VS Code writes it, such as `ctrl+shift+k`, or `cmd+shift+k` on
	 * macOS.
	 */
	readonly keybinding: string;

	/**
	 * Create a shortcut.
	 * @param _key The key, as the key of a key event names it, in lower case.
	 * @param _modifiers The modifiers it takes.
	 * @param _onMac Whether the shortcut is held as on macOS; the platform of the webview by default.
	 */
	constructor(
		private readonly _key: string,
		private readonly _modifiers: KeyboardShortcutModifiers = {},
		private readonly _onMac: boolean = IS_MAC
	) {
		this.keybinding = this.keybindingOn(this._onMac);
		this.label = getKeybindingLabel(this.keybinding, this._onMac);
	}

	/**
	 * Indicate whether a key event is the shortcut.
	 * @param event The key event.
	 * @returns `true` when the key and exactly the modifiers of the shortcut are pressed.
	 */
	matches(event: ShortcutKeyEvent): boolean {
		const { primary = true, shift = false, alt = false } = this._modifiers;
		const primaryHeld = this._onMac ? event.metaKey : event.ctrlKey;
		const otherHeld = this._onMac ? event.ctrlKey : event.metaKey;

		return primaryHeld === primary
			&& !otherHeld
			&& event.key.toLowerCase() === this._key
			&& event.shiftKey === shift
			&& event.altKey === alt;
	}

	/**
	 * Write the shortcut as a keybinding of VS Code on macOS or off it.
	 * @param onMac Whether the keybinding is written for macOS.
	 * @returns The keybinding.
	 */
	keybindingOn(onMac: boolean): string {
		const { primary = true, shift = false, alt = false } = this._modifiers;
		const parts = [
			...(primary ? [onMac ? 'cmd' : 'ctrl'] : []),
			...(shift ? ['shift'] : []),
			...(alt ? ['alt'] : []),
			KEYBINDING_KEYS[this._key] ?? this._key
		];

		return parts.join('+');
	}
}
