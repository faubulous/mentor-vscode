import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import { Store } from '@faubulous/mentor-rdf';
import { getShapeGraphCandidates, isShapesGraph } from '@src/utilities/shacl';

/**
 * Builds a store double whose graphs all contain SHACL shapes.
 */
function createStore(graphs: string[]) {
	return {
		getGraphs: () => graphs,
		any: () => true,
	} as any;
}

describe('getShapeGraphCandidates', () => {
	it('returns sorted shape graph URIs and skips inference graphs', () => {
		const store = createStore([
			'workspace:///b.ttl',
			'http://www.w3.org/ns/shacl#',
			'workspace:///a.ttl',
			'workspace:///a.ttl?inference',
		]);

		expect(getShapeGraphCandidates(store)).toEqual([
			'http://www.w3.org/ns/shacl#',
			'workspace:///a.ttl',
			'workspace:///b.ttl',
		]);
	});
});

describe('isShapesGraph', () => {
	const GRAPH = 'workspace:///shapes.ttl';

	/**
	 * Loads a Turtle document into a fresh store under the test graph.
	 */
	function load(turtle: string): Store {
		const store = new Store();

		store.loadTurtle(`PREFIX sh: <http://www.w3.org/ns/shacl#>\nPREFIX : <https://example.org/>\n${turtle}`, GRAPH, false);

		return store;
	}

	it('recognises a graph with a typed node shape', () => {
		expect(isShapesGraph(load(':Shape a sh:NodeShape .'), GRAPH)).toBe(true);
	});

	it('recognises a graph with an untyped shape that has a target', () => {
		expect(isShapesGraph(load(':Shape sh:targetClass :Pump .'), GRAPH)).toBe(true);
	});

	it('recognises a graph with an untyped property shape', () => {
		expect(isShapesGraph(load(':Shape sh:path :name .'), GRAPH)).toBe(true);
	});

	it('does not recognise a graph without shapes', () => {
		expect(isShapesGraph(load(':Pump a :Class .'), GRAPH)).toBe(false);
	});
});
