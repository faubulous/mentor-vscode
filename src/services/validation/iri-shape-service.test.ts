import { afterEach, describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';
import { IncrementalIriValidator, SH, Store, VocabularyRepository } from '@faubulous/mentor-rdf';
import { IriShapeService } from '@src/services/validation/iri-shape-service';
import { replaceGraphQuads } from '@src/utilities/rdf';

const SHAPE_GRAPH = 'workspace:///shapes/core.ttl';

const DOCUMENT_GRAPH = 'workspace:///ontology.ttl';

const OTHER_GRAPH = 'workspace:///other.ttl';

const SHAPES = `
PREFIX shx: <https://w3id.org/mentor-vscode/shacl/1.0#>
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX sh: <http://www.w3.org/ns/shacl#>
PREFIX : <https://example.org/shapes#>

:ClassShape a sh:NodeShape ;
    sh:targetClass owl:Class ;
    shx:iri [ a shx:IriShape ; shx:localPart "{rdfs:label|pascal}" ] .
`;

const DOCUMENT = `
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX : <https://example.org/plant#>

:Pump a owl:Class ; rdfs:label "Water pump" .
:Valve a owl:Class ; rdfs:label "Valve" .
`;

/**
 * Builds the service over a real store holding the shape graph and the document, with doubles for
 * the services it reads the profiles and shape sources from.
 */
function createService(options: { shapes?: string; document?: string; shapeGraphs?: string[]; referenced?: string[]; other?: string } = {}) {
	const store = new Store();

	store.loadTurtle(options.shapes ?? SHAPES, SHAPE_GRAPH, false);
	store.loadTurtle(options.document ?? DOCUMENT, DOCUMENT_GRAPH, false);

	if (options.other) {
		store.loadTurtle(options.other, OTHER_GRAPH, false);
	}

	const readShapeSource = vi.fn(async () => options.shapes ?? SHAPES);
	const shapeGraphs = {
		ensureLoaded: vi.fn(async () => undefined),
		readShapeSource,
		onDidChangeShapeGraphs: () => ({ dispose: () => undefined }),
	};

	const resolver = { getEffectiveShapeGraphs: () => options.shapeGraphs ?? [SHAPE_GRAPH] };
	const profileSettings = { getMergedSettings: () => ({ profiles: { core: { shapes: options.referenced ?? [SHAPE_GRAPH] } } }) };
	const contextService = { contexts: {} };

	const service = new IriShapeService(store, new VocabularyRepository(store), contextService as any, resolver, shapeGraphs as any, profileSettings as any);

	return { service, store, readShapeSource };
}

/**
 * A document context double for a graph of the store.
 */
function createContext(graph: string = DOCUMENT_GRAPH, namespaces: Record<string, string> = { '': 'https://example.org/plant#' }): any {
	return {
		uri: vscode.Uri.parse(`file:///w/${graph.substring('workspace:///'.length)}`),
		graphIri: vscode.Uri.parse(graph),
		graphs: [graph],
		namespaces,
		baseIri: undefined,
		subjects: { first: () => undefined },
		takeLoadedStatements: vi.fn(() => undefined),
	};
}

/**
 * Gives the calls that read statements of the document graph from the store.
 * @param matchAll The spy on the `matchAll` method of the store.
 */
function getDocumentReads(matchAll: { mock: { calls: unknown[][] } }): unknown[][] {
	return matchAll.mock.calls.filter(call => JSON.stringify(call[0]) === JSON.stringify([DOCUMENT_GRAPH]));
}

/**
 * Loads a new text into the graph of a document as its context does, changing only the statements
 * that differ, and keeps the change on the context.
 * @param store The store.
 * @param context The context double of the document.
 * @param text The new text of the document.
 * @param keepChange Whether the context keeps the change, as it does for a small one.
 */
function loadEdit(store: Store, context: any, text: string, keepChange = true): void {
	const parsed = new Store();
	const graph = store.dataFactory.namedNode(DOCUMENT_GRAPH);

	parsed.loadTurtle(text, DOCUMENT_GRAPH, false);

	const fromVersion = store.getGraphVersion(DOCUMENT_GRAPH);
	const change = replaceGraphQuads(store, graph, [...parsed.matchQuads(null, null, null, graph)]);

	context.graphChange = keepChange ? { graphUri: DOCUMENT_GRAPH, fromVersion, toVersion: store.getGraphVersion(DOCUMENT_GRAPH), ...change } : undefined;
}

describe('IriShapeService', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	test('applies the change of the last load to the checker of the last check', async () => {
		const { service, store } = createService();
		const context = createContext();

		await service.validateDocument(context);

		const update = vi.spyOn(IncrementalIriValidator.prototype, 'update');

		loadEdit(store, context, DOCUMENT.replace('"Water pump"', '"Pump"'));

		expect(await service.validateDocument(context)).toEqual([]);
		expect(update).toHaveBeenCalledTimes(1);

		loadEdit(store, context, DOCUMENT.replace('"Valve"', '"Gate valve"'));

		const results = await service.validateDocument(context);

		expect(results.map(result => result.expected)).toEqual(['https://example.org/plant#WaterPump', 'https://example.org/plant#GateValve']);
		expect(update).toHaveBeenCalledTimes(2);
	});

	test('indexes the statements the last load parsed instead of reading them from the store', async () => {
		const { service, store } = createService();
		const context = createContext();
		const quads = [...store.matchQuads(null, null, null, store.dataFactory.namedNode(DOCUMENT_GRAPH))];

		context.takeLoadedStatements = vi.fn(() => ({ graphUri: DOCUMENT_GRAPH, version: store.getGraphVersion(DOCUMENT_GRAPH), quads }));

		const matchAll = vi.spyOn(store, 'matchAll');
		const results = await service.validateDocument(context);

		expect(results.map(result => result.expected)).toEqual(['https://example.org/plant#WaterPump']);
		expect(getDocumentReads(matchAll)).toEqual([]);
	});

	test('reads the store when the statements the last load parsed are not those of the current graph', async () => {
		const { service, store } = createService();
		const context = createContext();

		context.takeLoadedStatements = vi.fn(() => ({ graphUri: DOCUMENT_GRAPH, version: store.getGraphVersion(DOCUMENT_GRAPH) - 1, quads: [] }));

		const matchAll = vi.spyOn(store, 'matchAll');
		const results = await service.validateDocument(context);

		expect(results.map(result => result.expected)).toEqual(['https://example.org/plant#WaterPump']);
		expect(getDocumentReads(matchAll)).not.toEqual([]);
	});

	test('releases the statements the last load parsed when no profile matches the document', async () => {
		const { service } = createService({ shapeGraphs: [] });
		const context = createContext();

		await service.validateDocument(context);

		expect(context.takeLoadedStatements).toHaveBeenCalledTimes(1);
	});

	test('checks a document in full when the change of the last load is not kept', async () => {
		const { service, store } = createService();
		const context = createContext();

		await service.validateDocument(context);

		const update = vi.spyOn(IncrementalIriValidator.prototype, 'update');

		loadEdit(store, context, DOCUMENT.replace('"Water pump"', '"Pump"'), false);

		expect(await service.validateDocument(context)).toEqual([]);
		expect(update).not.toHaveBeenCalled();
	});

	test('checks a document in full when the change of the last load starts at another state', async () => {
		const { service, store } = createService();
		const context = createContext();

		await service.validateDocument(context);

		const update = vi.spyOn(IncrementalIriValidator.prototype, 'update');

		loadEdit(store, context, DOCUMENT.replace('"Water pump"', '"Pump"'));
		loadEdit(store, context, DOCUMENT.replace('"Valve"', '"Gate valve"'));

		const results = await service.validateDocument(context);

		expect(results.map(result => result.expected)).toEqual(['https://example.org/plant#WaterPump', 'https://example.org/plant#GateValve']);
		expect(update).not.toHaveBeenCalled();
	});

	test('checks a document in full when its prefixes change', async () => {
		const { service } = createService();
		const context = createContext();

		await service.validateDocument(context);

		const results = await service.validateDocument({ ...context, namespaces: { '': 'https://example.org/other#' } });

		expect(results).toEqual([]);
	});

	test('keeps the shapes of several shape graphs together while the graphs do not change', async () => {
		const { service, store } = createService();
		const other = 'workspace:///shapes/other.ttl';

		store.loadTurtle(SHAPES.replace(':ClassShape', ':OtherShape'), other, false);

		const first = await service.getShapes([SHAPE_GRAPH, other]);

		expect(await service.getShapes([SHAPE_GRAPH, other])).toBe(first);

		store.loadTurtle(SHAPES, other, false);

		expect(await service.getShapes([SHAPE_GRAPH, other])).not.toBe(first);
	});

	test('reports an IRI that does not follow its IRI shape, with the expected IRI', async () => {
		const { service } = createService();

		const results = await service.validateDocument(createContext());

		expect(results).toHaveLength(1);
		expect(results[0]).toMatchObject({
			code: 'iri-nonconforming',
			severity: SH.Warning,
			expected: 'https://example.org/plant#WaterPump',
		});
		expect(results[0].focusNode?.value).toBe('https://example.org/plant#Pump');
	});

	test('keeps the results of the last validation of a document', async () => {
		const { service } = createService();
		const context = createContext();

		await service.validateDocument(context);

		expect(service.getValidationResults(context.uri.toString())).toHaveLength(1);

		service.clearValidationResults(context.uri.toString());

		expect(service.getValidationResults(context.uri.toString())).toHaveLength(0);
	});

	test('checks nothing when no profile matches the document', async () => {
		const { service } = createService({ shapeGraphs: [] });

		expect(await service.validateDocument(createContext())).toEqual([]);
	});

	test('reads the prefixes of the templates from the source of a shape graph without a document', async () => {
		const { service, readShapeSource } = createService();

		await service.validateDocument(createContext());

		expect(readShapeSource).toHaveBeenCalledWith(SHAPE_GRAPH);
	});

	test('reads a shape graph once per version', async () => {
		const { service, store, readShapeSource } = createService();

		const first = await service.getShapes([SHAPE_GRAPH]);
		const second = await service.getShapes([SHAPE_GRAPH]);

		expect(second).toBe(first);
		expect(readShapeSource).toHaveBeenCalledTimes(1);

		store.loadTurtle(SHAPES + '\n:Extra a sh:NodeShape .', SHAPE_GRAPH, false);

		const third = await service.getShapes([SHAPE_GRAPH]);

		expect(third).not.toBe(first);
	});

	test('reports a collision when the expected IRI is described in another graph', async () => {
		const { service } = createService({
			other: '<https://example.org/plant#WaterPump> a <http://www.w3.org/2002/07/owl#Class> .',
		});

		const results = await service.validateDocument(createContext());

		expect(results).toHaveLength(1);
		expect(results[0]).toMatchObject({ code: 'iri-collision', severity: SH.Violation });
	});

	test('reports a collision when the expected IRI is described in the document by statements the shapes do not read', async () => {
		const { service } = createService({
			document: DOCUMENT + '\n:WaterPump rdfs:comment "Taken." .',
		});

		const results = await service.validateDocument(createContext());

		expect(results.map(result => result.code)).toEqual(['iri-collision']);
	});

	test('gives the problems in the IRI shapes of a shape graph a profile uses', async () => {
		const shapes = SHAPES.replace('{rdfs:label|pascal}', '{rdfs:label|unknown}');
		const { service } = createService({ shapes });

		const problems = await service.getShapeProblems(createContext(SHAPE_GRAPH, {}));

		expect(problems.map(problem => problem.code)).toEqual(['iri-template-invalid']);
	});

	test('gives no problems for a document that no profile uses as a shape graph', async () => {
		const shapes = SHAPES.replace('{rdfs:label|pascal}', '{rdfs:label|unknown}');
		const { service } = createService({ shapes, referenced: [] });

		expect(await service.getShapeProblems(createContext(SHAPE_GRAPH, {}))).toEqual([]);
	});
});
