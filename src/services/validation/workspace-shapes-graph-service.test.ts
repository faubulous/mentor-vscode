import { afterEach, describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';
import { Store } from '@faubulous/mentor-rdf';
import { EMPTY_REPOSITORY_CONFIGURATION, RepositoryConfiguration } from '@src/services/core/configuration/repository-configuration';
import { ValidationConfiguration } from '@src/services/core/configuration/validation-configuration';
import { WorkspaceShapesGraphService } from './workspace-shapes-graph-service';

const CORE_SHAPES = 'workspace:///shapes/core.ttl';

const TAXONOMY_SHAPES = 'workspace:///shapes/taxonomy.ttl';

const ONTOLOGY = 'workspace:///ontologies/plant.ttl';

const SHAPES = `
PREFIX sh: <http://www.w3.org/ns/shacl#>
PREFIX : <https://example.org/shapes#>

:ClassShape a sh:NodeShape .
`;

const DATA = `
PREFIX : <https://example.org/plant#>

:Pump a :Class .
`;

/**
 * Builds the service over a real store holding the given workspace graphs, with doubles for the
 * services it reads the indexed documents, the repository configuration and the RDF extensions from.
 * @param graphs The Turtle text of each graph, by graph URI.
 */
function createService(graphs: Record<string, string> = { [CORE_SHAPES]: SHAPES, [TAXONOMY_SHAPES]: SHAPES, [ONTOLOGY]: DATA }) {
	const store = new Store();
	const contexts: Record<string, unknown> = {};

	for (const [graph, text] of Object.entries(graphs)) {
		store.loadTurtle(text, graph, false);
		contexts[graph] = createContext(graph);
	}

	const onDidChangeDocumentContext = new vscode.EventEmitter<unknown>();
	const onDidFinishIndexing = new vscode.EventEmitter<boolean>();
	const onDidChangeConfiguration = new vscode.EventEmitter<void>();
	const configurationService = { configuration: EMPTY_REPOSITORY_CONFIGURATION as RepositoryConfiguration | undefined, onDidChange: onDidChangeConfiguration.event };
	const contextService = { contexts, onDidChangeDocumentContext: onDidChangeDocumentContext.event };
	const indexerService = { onDidFinishIndexing: onDidFinishIndexing.event };
	const documentFactory = { supportedExtensions: { '.ttl': { isTripleSource: true }, '.sparql': { isTripleSource: false } } };

	const service = new WorkspaceShapesGraphService(store, contextService as any, configurationService as any, indexerService as any, documentFactory as any);

	/**
	 * Replaces the validation section of the repository configuration.
	 * @param validation The entries of the section.
	 */
	const configure = (validation: Partial<ValidationConfiguration>) => {
		configurationService.configuration = { validation: { ...EMPTY_REPOSITORY_CONFIGURATION.validation, ...validation } };
	};

	return { service, store, contexts, configurationService, configure, onDidChangeDocumentContext, onDidFinishIndexing, onDidChangeConfiguration };
}

/**
 * A document context double for a graph.
 * @param graph The graph URI.
 */
function createContext(graph: string): any {
	return { graphIri: vscode.Uri.parse(graph), graphs: [graph] };
}

describe('WorkspaceShapesGraphService', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	test('lists the workspace graphs that hold shapes, sorted', () => {
		const { service } = createService({ [TAXONOMY_SHAPES]: SHAPES, [ONTOLOGY]: DATA, [CORE_SHAPES]: SHAPES, 'untitled:Untitled-1': SHAPES });

		expect(service.getShapesGraphs()).toEqual([CORE_SHAPES, TAXONOMY_SHAPES]);
	});

	test('lists a graph that gained shapes and drops one that lost them', () => {
		const { service, store } = createService();

		expect(service.getShapesGraphs()).toEqual([CORE_SHAPES, TAXONOMY_SHAPES]);

		store.loadTurtle(SHAPES, ONTOLOGY, false);
		store.loadTurtle(DATA, CORE_SHAPES, false);

		expect(service.getShapesGraphs()).toEqual([ONTOLOGY, TAXONOMY_SHAPES]);
	});

	test('applies every shapes graph to a document when the configuration is empty', () => {
		const { service } = createService();

		expect(service.getApplyingShapes(createContext(ONTOLOGY))).toEqual({ shapesGraphs: [CORE_SHAPES, TAXONOMY_SHAPES], excludedShapes: new Set(), suppressions: [] });
	});

	test('applies the shapes graphs, exclusions and suppressions the configuration gives a document', () => {
		const { service, configure } = createService();
		const override = { kind: 'severity' as const, shape: 'https://example.org/shapes#ClassShape', severity: 'Info' as const, files: ['ontologies/**'] };

		configure({
			scopes: [{ shapes: ['shapes/taxonomy.ttl'], files: ['taxonomy/**'] }],
			exclusions: [{ kind: 'shape', shape: 'https://example.org/shapes#ClassShape', files: ['ontologies/**'] }],
			suppressions: [override, { ...override, files: ['taxonomy/**'] }],
		});

		expect(service.getApplyingShapes(createContext(ONTOLOGY))).toEqual({
			shapesGraphs: [CORE_SHAPES],
			excludedShapes: new Set(['https://example.org/shapes#ClassShape']),
			suppressions: [override],
		});
	});

	test('applies nothing before the configuration was read and to a document excluded as data', () => {
		const { service, configure, configurationService } = createService();

		configurationService.configuration = undefined;

		expect(service.getApplyingShapes(createContext(ONTOLOGY))).toBeUndefined();

		configure({ exclusions: [{ kind: 'data', data: ['ontologies/**'] }] });

		expect(service.getApplyingShapes(createContext(ONTOLOGY))).toBeUndefined();
	});

	test('applies nothing to a document outside the workspace', () => {
		const { service } = createService();

		expect(service.getApplyingShapes(createContext('untitled:Untitled-1'))).toBeUndefined();
	});

	test('gives the graphs of the workspace graph: workspace files not excluded as data and the framework vocabularies', () => {
		const { service, configure } = createService({ [CORE_SHAPES]: SHAPES, [ONTOLOGY]: DATA, 'workspace:///archive/plant.ttl': DATA, 'untitled:Untitled-1': DATA });

		configure({ exclusions: [{ kind: 'data', data: ['archive/**'] }] });

		const graphs = service.getWorkspaceGraphs();

		expect(graphs.has(CORE_SHAPES)).toBe(true);
		expect(graphs.has(ONTOLOGY)).toBe(true);
		expect(graphs.has('http://www.w3.org/2000/01/rdf-schema#')).toBe(true);
		expect(graphs.has('workspace:///archive/plant.ttl')).toBe(false);
		expect(graphs.has('untitled:Untitled-1')).toBe(false);
	});

	test('tells when the configuration changes', () => {
		const { service, onDidChangeConfiguration } = createService();
		const listener = vi.fn();

		service.onDidChange(listener);
		onDidChangeConfiguration.fire();

		expect(listener).toHaveBeenCalledTimes(1);
	});

	test('tells when a shapes graph changed after a reload, but not when another graph did', () => {
		vi.useFakeTimers();

		const { service, store, onDidChangeDocumentContext, onDidFinishIndexing } = createService();
		const listener = vi.fn();

		service.onDidChange(listener);
		onDidFinishIndexing.fire(true);
		vi.runAllTimers();

		expect(listener).toHaveBeenCalledTimes(1);

		store.loadTurtle(DATA + '\n:Valve a :Class .', ONTOLOGY, false);
		onDidChangeDocumentContext.fire(undefined);
		vi.runAllTimers();

		expect(listener).toHaveBeenCalledTimes(1);

		store.loadTurtle(SHAPES + '\n:PropertyShape a sh:PropertyShape .', CORE_SHAPES, false);
		onDidChangeDocumentContext.fire(undefined);
		vi.runAllTimers();

		expect(listener).toHaveBeenCalledTimes(2);
	});
});
