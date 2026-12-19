import type { Quad } from '@rdfjs/types';

/**
 * The statements the last load of a document parsed, with the version of its graph they were
 * loaded into, so that a consumer can index them without reading the graph back from the store.
 */
export interface DocumentLoadedStatements {
	/**
	 * The URI of the graph.
	 */
	readonly graphUri: string;

	/**
	 * The version of the graph after the load.
	 */
	readonly version: number;

	/**
	 * The statements, as parsed: a statement the document writes twice is in them twice.
	 */
	readonly quads: readonly Quad[];
}
