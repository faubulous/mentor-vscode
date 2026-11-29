/**
 * A position among the properties of a subject: before or after the statement of another predicate.
 */
export interface PropertyPosition {
	/**
	 * The IRI of the predicate the property stands next to.
	 */
	target: string;

	/**
	 * Whether the property stands before or after it.
	 */
	placement: 'before' | 'after';
}
