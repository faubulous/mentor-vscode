/**
 * A validation result as the layer keeps it: term keys and strings only, no
 * report dataset. Named nodes are kept as their IRI, which shares the string
 * with the store's term.
 */
export interface CompactResult {
	/**
	 * The key of the focus node.
	 */
	focusNode: string;

	/**
	 * The IRI of a predicate path, or a SPARQL-like rendering of a complex path
	 * (starting with `<`, `^` or `(`), or undefined for a node shape.
	 */
	path: string | undefined;

	/**
	 * The key of the value, if any.
	 */
	value: string | undefined;

	/**
	 * The key of the source shape.
	 */
	shape: string;

	/**
	 * The IRI of the constraint component.
	 */
	component: string;

	/**
	 * The IRI of the severity.
	 */
	severity: string;

	/**
	 * The first message, if any.
	 */
	message: string | undefined;
}
