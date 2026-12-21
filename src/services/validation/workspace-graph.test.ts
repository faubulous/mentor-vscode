import { describe, expect, test } from 'vitest';
import { Store, rdfs } from '@faubulous/mentor-rdf';
import { WorkspaceGraph } from './workspace-graph';

const WORKSPACE_FILE = 'workspace:///ontologies/plant.ttl';

const EXCLUDED_FILE = 'workspace:///archive/plant.ttl';

const DOCUMENT = 'untitled:Untitled-1';

const PLANT = 'https://example.org/plant#';

const PREFIXES = `
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX : <${PLANT}>
`;

/**
 * Builds a store with a workspace file, a file outside the workspace graph and the document's own
 * graph, and the workspace graph of the document over it.
 */
function createWorkspaceGraph(): { store: Store; graph: WorkspaceGraph } {
	const store = new Store();

	store.loadTurtle(`${PREFIXES} :Pump rdfs:subClassOf :Machine, [ a :Restriction ] .`, WORKSPACE_FILE, false);
	store.loadTurtle(`${PREFIXES} :Pump rdfs:subClassOf :Archived . :Valve a :Class .`, EXCLUDED_FILE, false);
	store.loadTurtle(`${PREFIXES} :Pump rdfs:subClassOf :Device, :Machine . :Gate a :Class .`, DOCUMENT, false);

	const graph = new WorkspaceGraph(store);

	graph.scopeTo(new Set([WORKSPACE_FILE]), [DOCUMENT]);

	return { store, graph };
}

describe('WorkspaceGraph', () => {
	test('finds subjects in the workspace graph and in the document', () => {
		const { store, graph } = createWorkspaceGraph();

		expect(graph.hasSubject(store.dataFactory.namedNode(`${PLANT}Pump`))).toBe(true);
		expect(graph.hasSubject(store.dataFactory.namedNode(`${PLANT}Gate`))).toBe(true);
		expect(graph.hasSubject(store.dataFactory.namedNode(`${PLANT}Valve`))).toBe(false);
	});

	test('reads the super classes of a class from the workspace graph and the document', () => {
		const { store, graph } = createWorkspaceGraph();
		const superClasses = graph.getObjects(store.dataFactory.namedNode(`${PLANT}Pump`), rdfs.subClassOf.value);

		expect([...new Set(superClasses.filter(term => term.termType === 'NamedNode').map(term => term.value))].sort()).toEqual([
			`${PLANT}Device`,
			`${PLANT}Machine`,
		]);
	});

	test('follows the graphs it is scoped to', () => {
		const { store, graph } = createWorkspaceGraph();

		graph.scopeTo(new Set([EXCLUDED_FILE]), []);

		expect(graph.hasSubject(store.dataFactory.namedNode(`${PLANT}Valve`))).toBe(true);
		expect(graph.hasSubject(store.dataFactory.namedNode(`${PLANT}Gate`))).toBe(false);
	});

	test('reads nothing before it is scoped', () => {
		const store = new Store().loadTurtle(`${PREFIXES} :Gate a :Class .`, DOCUMENT, false);

		expect(new WorkspaceGraph(store).hasSubject(store.dataFactory.namedNode(`${PLANT}Gate`))).toBe(false);
	});
});
