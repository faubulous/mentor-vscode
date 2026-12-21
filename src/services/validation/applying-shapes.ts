import { ValidationSuppression } from '@src/services/core/configuration/validation-suppression';

/**
 * The shapes that apply to a document: the shapes graphs whose reach includes it, the shapes of
 * those graphs that are excluded from it, and the suppressions of its results.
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

	/**
	 * The result suppressions, and the severity overrides that apply to the document, in the order
	 * of the configuration.
	 */
	readonly suppressions: readonly ValidationSuppression[];
}
