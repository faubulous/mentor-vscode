/**
 * A scope of the repository configuration: restricts the shapes graphs it names to the files it
 * lists. A shapes graph without a scope applies to the whole workspace.
 */
export interface ShapesScope {
	/**
	 * The shapes graphs, as paths or globs relative to the workspace root.
	 */
	readonly shapes: readonly string[];

	/**
	 * The files the shapes graphs apply to, as globs relative to the workspace root.
	 */
	readonly files: readonly string[];

	/**
	 * Why the scope exists, for the people who read the configuration.
	 */
	readonly reason?: string;
}
