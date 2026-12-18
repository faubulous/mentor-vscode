import { describe, expect, test } from 'vitest';
import { Store } from '@faubulous/mentor-rdf';
import { WorkspaceGraph } from './workspace-graph';

const WORKSPACE_FILE = 'workspace:///ontologies/plant.ttl';

const EXCLUDED_FILE = 'workspace:///archive/plant.ttl';

const DOCUMENT = 'untitled:Untitled-1';

const PREFIXES = `
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX : <https://example.org/plant#>
`;

/**
 * Builds the workspace graph of a document over a store with a workspace file, a file outside the
 * workspace graph and the document's own graph.
 */
function createWorkspaceGraph(): WorkspaceGraph {
	const store = new Store();

	store.loadTurtle(`${PREFIXES} :Pump rdfs:subClassOf :Machine, [ a :Restriction ] .`, WORKSPACE_FILE, false);
	store.loadTurtle(`${PREFIXES} :Pump rdfs:subClassOf :Archived . :Valve a :Class .`, EXCLUDED_FILE, false);
	store.loadTurtle(`${PREFIXES} :Pump rdfs:subClassOf :Device, :Machine . :Gate a :Class .`, DOCUMENT, false);

	return new WorkspaceGraph(store, new Set([WORKSPACE_FILE]), [DOCUMENT]);
}

describe('WorkspaceGraph', () => {
	test('finds subjects in the workspace graph and in the document', () => {
		const graph = createWorkspaceGraph();

		expect(graph.hasSubject('https://example.org/plant#Pump')).toBe(true);
		expect(graph.hasSubject('https://example.org/plant#Gate')).toBe(true);
		expect(graph.hasSubject('https://example.org/plant#Valve')).toBe(false);
	});

	test('gives the named super classes of a class once, from the workspace graph and the document', () => {
		const graph = createWorkspaceGraph();

		expect([...graph.getSuperClasses('https://example.org/plant#Pump')].sort()).toEqual([
			'https://example.org/plant#Device',
			'https://example.org/plant#Machine',
		]);
	});
});
