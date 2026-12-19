import type { Quad } from '@rdfjs/types';

/**
 * The statements the last load of a document added to and deleted from its graph, with the
 * versions of the graph in the store before and after, so that a consumer that holds the state of
 * the graph at the first version can bring it to the second without reading the graph again.
 */
export interface DocumentGraphChange {
	/**
	 * The URI of the graph.
	 */
	readonly graphUri: string;

	/**
	 * The version of the graph before the load.
	 */
	readonly fromVersion: number;

	/**
	 * The version of the graph after the load.
	 */
	readonly toVersion: number;

	/**
	 * The statements the load added.
	 */
	readonly added: readonly Quad[];

	/**
	 * The statements the load deleted.
	 */
	readonly deleted: readonly Quad[];
}
