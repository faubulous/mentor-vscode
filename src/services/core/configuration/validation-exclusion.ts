/**
 * An exclusion that stops shapes graphs from applying to some files. `files: ['**']` switches a
 * shapes graph off.
 */
export interface ShapesGraphExclusion {
	/**
	 * The kind of exclusion.
	 */
	readonly kind: 'shapesGraph';

	/**
	 * The shapes graphs, as paths or globs relative to the workspace root.
	 */
	readonly shapes: readonly string[];

	/**
	 * The files they no longer apply to, as globs relative to the workspace root.
	 */
	readonly files: readonly string[];

	/**
	 * Why the exclusion exists.
	 */
	readonly reason?: string;
}

/**
 * An exclusion that stops one named shape from applying to some files.
 */
export interface ShapeExclusion {
	/**
	 * The kind of exclusion.
	 */
	readonly kind: 'shape';

	/**
	 * The IRI of the node shape or property shape.
	 */
	readonly shape: string;

	/**
	 * The files it no longer applies to, as globs relative to the workspace root.
	 */
	readonly files: readonly string[];

	/**
	 * Why the exclusion exists.
	 */
	readonly reason?: string;
}

/**
 * An exclusion that leaves files out of the workspace graph as data. They stay indexed for
 * editing, are not validated, and do not count for collisions and counters.
 */
export interface DataExclusion {
	/**
	 * The kind of exclusion.
	 */
	readonly kind: 'data';

	/**
	 * The files, as globs relative to the workspace root.
	 */
	readonly data: readonly string[];

	/**
	 * Why the exclusion exists.
	 */
	readonly reason?: string;
}

/**
 * One of the three kinds of exclusion of the repository configuration. The kinds are kept in one
 * file because they only exist as members of this union.
 */
export type ValidationExclusion = ShapesGraphExclusion | ShapeExclusion | DataExclusion;
