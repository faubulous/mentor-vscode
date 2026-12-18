/**
 * The shapes that apply to a document: the shapes graphs whose reach includes it, and the shapes
 * of those graphs that are excluded from it.
 */
export interface ApplyingShapes {
	/**
	 * The URIs of the shapes graphs that apply, sorted.
	 */
	readonly shapesGraphs: readonly string[];

	/**
	 * The IRIs of the node shapes and property shapes that are excluded from the document.
	 */
	readonly excludedShapes: ReadonlySet<string>;
}
