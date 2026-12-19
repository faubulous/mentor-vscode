/**
 * The named shape a validation result comes from, and the shapes graph that states it, which the
 * quick fixes on the result suppress or exclude.
 */
export interface ResultShape {
	/**
	 * The IRI of the node shape, property shape or IRI shape.
	 */
	readonly shape: string;

	/**
	 * The URI of the shapes graph.
	 */
	readonly shapesGraph: string;
}
