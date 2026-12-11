/**
 * The symbols a key label is written with that a monospace font draws poorly, if at all: the
 * arrow keys and the modifiers of macOS.
 */
const SYMBOL_PATTERN = /([←↑→↓⌃⌥⇧⌘]+)/;

/**
 * The properties of a {@link KeyLabel}.
 */
interface KeyLabelProps {
	/**
	 * The label of the keys, such as `Shift+↑↓`.
	 */
	keys: string;

	/**
	 * The class of the label.
	 */
	className?: string;
}

/**
 * The label of keys, its symbols set in the font of the interface, as VS Code writes them, and the
 * rest in the font of the label.
 * @param props The properties of the label.
 * @returns The label.
 */
export function KeyLabel({ keys, className }: KeyLabelProps): React.JSX.Element {
	// Splitting by a pattern with a group puts the symbols at the odd indices.
	const parts = keys.split(SYMBOL_PATTERN);

	return (
		<span className={className}>
			{parts.map((part, index) => index % 2 === 1 ? <span key={index} className="key-label-symbol">{part}</span> : part)}
		</span>
	);
}
