/**
 * A problem in the repository configuration file, at a place in its text.
 */
export interface ConfigurationProblem {
	/**
	 * What the problem is about: a JSON syntax error, the structure of the whole file, or a single
	 * entry, which is left out while the rest applies.
	 */
	readonly kind: 'syntax' | 'file' | 'entry';

	/**
	 * What is wrong, in a sentence.
	 */
	readonly message: string;

	/**
	 * The offset of the text the problem is about.
	 */
	readonly offset: number;

	/**
	 * The length of the text the problem is about.
	 */
	readonly length: number;
}
