/**
 * A key hint of the status line: a key and the word that says what it does, or a word alone.
 */
export interface StatusLineHint {
	/**
	 * The key, as a menu writes it; absent where the hint is a word alone.
	 */
	keys?: string;

	/**
	 * What the key does, or what to do.
	 */
	text: string;
}
