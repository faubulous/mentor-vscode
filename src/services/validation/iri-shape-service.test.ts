import { afterEach, describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';
import { IncrementalIriValidator, SH, Store } from '@faubulous/mentor-rdf';
import { IriShapeService } from '@src/services/validation/iri-shape-service';
import { RdfDataFactory, replaceGraphQuads } from '@src/utilities/rdf';
import { createTurtleDocument } from '@src/utilities/mocks/factories';
import { ValidationSuppression } from '@src/services/core/configuration/validation-suppression';

const SHAPE_GRAPH = 'workspace:///shapes/core.ttl';

const DOCUMENT_GRAPH = 'workspace:///ontology.ttl';

const OTHER_GRAPH = 'workspace:///other.ttl';

const CLASS_SHAPE = 'https://example.org/shapes#ClassShape';

const SHAPES = `
PREFIX mint: <https://w3id.org/mentor-vscode/mint#>
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX sh: <http://www.w3.org/ns/shacl#>
PREFIX : <https://example.org/shapes#>

:ClassShape a sh:NodeShape ;
    sh:targetClass owl:Class ;
    mint:iri [ a mint:IriShape ; mint:localPart "{rdfs:label|pascal}" ] .
`;

const DOCUMENT = `
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX : <https://example.org/plant#>

:Pump a owl:Class ; rdfs:label "Water pump" .
:Valve a owl:Class ; rdfs:label "Valve" .
`;

/**
 * The prefixes the shapes graph declares, as its document context holds them.
 */
const SHAPE_PREFIXES = {
	mint: 'https://w3id.org/mentor-vscode/mint#',
	owl: 'http://www.w3.org/2002/07/owl#',
	rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
	sh: 'http://www.w3.org/ns/shacl#',
	skos: 'http://www.w3.org/2004/02/skos/core#',
	plant: 'https://example.org/plant#',
	'': 'https://example.org/shapes#',
};

/**
 * The options of the service under test.
 */
interface ServiceOptions {
	/**
	 * The text of the shapes graph.
	 */
	shapes?: string;

	/**
	 * The text of the document.
	 */
	document?: string;

	/**
	 * The shapes graphs that apply to the document; none when it is excluded as data.
	 */
	applyingShapesGraphs?: string[] | null;

	/**
	 * The shapes excluded from the document.
	 */
	excludedShapes?: string[];

	/**
	 * The shapes graphs of the workspace.
	 */
	workspaceShapesGraphs?: string[];

	/**
	 * The text of another graph of the workspace.
	 */
	other?: string;

	/**
	 * The graphs of the workspace graph; all graphs of the test when not given.
	 */
	workspaceGraphs?: string[];

	/**
	 * The suppressions that concern the document.
	 */
	suppressions?: ValidationSuppression[];
}

/**
 * Builds the service over a real store holding the shapes graph and the document, with a double
 * for the service it learns the shapes graphs of the workspace and where they apply from.
 */
function createService(options: ServiceOptions = {}) {
	const store = new Store();

	store.loadTurtle(options.shapes ?? SHAPES, SHAPE_GRAPH, false);
	store.loadTurtle(options.document ?? DOCUMENT, DOCUMENT_GRAPH, false);

	if (options.other) {
		store.loadTurtle(options.other, OTHER_GRAPH, false);
	}

	const applyingShapesGraphs = options.applyingShapesGraphs === undefined ? [SHAPE_GRAPH] : options.applyingShapesGraphs;
	const workspaceShapes = {
		getShapesGraphs: () => options.workspaceShapesGraphs ?? [SHAPE_GRAPH],
		getWorkspaceGraphs: () => new Set(options.workspaceGraphs ?? [SHAPE_GRAPH, DOCUMENT_GRAPH, OTHER_GRAPH]),
		getApplyingShapes: () => applyingShapesGraphs ? { shapesGraphs: applyingShapesGraphs, excludedShapes: new Set(options.excludedShapes ?? []), suppressions: options.suppressions ?? [] } : undefined,
		onDidChange: () => ({ dispose: () => undefined }),
	};

	const contextService = { contexts: { 'file:///w/shapes/core.ttl': { graphs: [SHAPE_GRAPH], namespaces: SHAPE_PREFIXES } } };
	const service = new IriShapeService(store, contextService as any, workspaceShapes as any);

	return { service, store };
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

	test('releases the statements the last load parsed when no shapes graph applies to the document', async () => {
		const { service } = createService({ applyingShapesGraphs: [] });
		const context = createContext();

		await service.validateDocument(context);

		expect(context.takeLoadedStatements).toHaveBeenCalledTimes(1);
	});

	test('validates a document that is not open without keeping its validator', async () => {
		const { service, store } = createService();
		const context = createContext();

		const results = await service.validateUnopenedDocument(context);

		expect(results.map(result => result.expected)).toEqual(['https://example.org/plant#WaterPump']);
		expect(service.getValidationResults(context.uri.toString())).toEqual(results);

		const update = vi.spyOn(IncrementalIriValidator.prototype, 'update');

		loadEdit(store, context, DOCUMENT.replace('"Water pump"', '"Pump"'));

		expect(await service.validateDocument(context)).toEqual([]);
		expect(update).not.toHaveBeenCalled();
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

	test('keeps the shapes of several shapes graphs together while the graphs do not change', async () => {
		const { service, store } = createService();
		const other = 'workspace:///shapes/other.ttl';

		store.loadTurtle(SHAPES.replace(':ClassShape', ':OtherShape'), other, false);

		const first = service.getShapes([SHAPE_GRAPH, other]);

		expect(service.getShapes([SHAPE_GRAPH, other])).toBe(first);

		store.loadTurtle(SHAPES, other, false);

		expect(service.getShapes([SHAPE_GRAPH, other])).not.toBe(first);
	});

	test('reports an IRI that does not follow its IRI shape, with the expected IRI', async () => {
		const { service } = createService();

		const results = await service.validateDocument(createContext());

		expect(results).toHaveLength(1);
		expect(results[0]).toMatchObject({
			code: 'NonconformingIri',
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

	test('checks nothing when no shapes graph applies to the document', async () => {
		const { service } = createService({ applyingShapesGraphs: [] });

		expect(await service.validateDocument(createContext())).toEqual([]);
	});

	test('checks nothing in a document that is excluded as data', async () => {
		const { service } = createService({ applyingShapesGraphs: null });

		expect(await service.validateDocument(createContext())).toEqual([]);
	});

	test('leaves out the IRI shape of a node shape that is excluded from the document', async () => {
		const { service } = createService({ excludedShapes: ['https://example.org/shapes#ClassShape'] });

		expect(await service.validateDocument(createContext())).toEqual([]);
	});

	test('leaves out an IRI shape that is excluded from the document by its own IRI', async () => {
		const shapes = SHAPES.replace('mint:iri [ a mint:IriShape ;', 'mint:iri :ClassIri .\n:ClassIri a mint:IriShape ;').replace('" ] .', '" .');
		const { service } = createService({ shapes, excludedShapes: ['https://example.org/shapes#ClassIri'] });

		expect(await service.validateDocument(createContext())).toEqual([]);
		expect(await createService({ shapes }).service.validateDocument(createContext())).toHaveLength(1);
	});

	test('leaves out a result that a result suppression names', async () => {
		const suppression = { kind: 'result' as const, focusNode: 'https://example.org/plant#Pump', shape: CLASS_SHAPE, constraint: 'NonconformingIri' };

		expect(await createService({ suppressions: [suppression] }).service.validateDocument(createContext())).toEqual([]);
		expect(await createService({ suppressions: [{ ...suppression, constraint: 'IriCollision' }] }).service.validateDocument(createContext())).toHaveLength(1);
		expect(await createService({ suppressions: [{ ...suppression, focusNode: 'https://example.org/plant#Valve' }] }).service.validateDocument(createContext())).toHaveLength(1);
	});

	test('gives a result the severity of the last severity override of its shape', async () => {
		const { service } = createService({
			suppressions: [
				{ kind: 'severity', shape: CLASS_SHAPE, severity: 'Violation' },
				{ kind: 'severity', shape: CLASS_SHAPE, severity: 'Info' },
				{ kind: 'severity', shape: 'https://example.org/shapes#OtherShape', severity: 'Violation' },
			],
		});

		const results = await service.validateDocument(createContext());

		expect(results.map(result => result.severity)).toEqual([SH.Info]);
		expect(service.getValidationResults(createContext().uri.toString())).toEqual(results);
	});

	test('names the node shape and the shapes graph a result comes from', async () => {
		const { service } = createService();
		const [result] = await service.validateDocument(createContext());

		expect(service.getResultShape(result)).toEqual({ shape: CLASS_SHAPE, shapesGraph: SHAPE_GRAPH });
	});

	test('names a named IRI shape when only blank node shapes hold it', async () => {
		const shapes = SHAPES.replace(':ClassShape a sh:NodeShape', '[] a sh:NodeShape').replace('mint:iri [ a mint:IriShape ;', 'mint:iri :ClassIri .\n:ClassIri a mint:IriShape ;').replace('" ] .', '" .');
		const { service } = createService({ shapes });
		const [result] = await service.validateDocument(createContext());

		expect(service.getResultShape(result)).toEqual({ shape: 'https://example.org/shapes#ClassIri', shapesGraph: SHAPE_GRAPH });
	});

	test('names no shape when only blank nodes name it', async () => {
		const shapes = SHAPES.replace(':ClassShape a sh:NodeShape', '[] a sh:NodeShape');
		const { service } = createService({ shapes });
		const [result] = await service.validateDocument(createContext());

		expect(service.getResultShape(result)).toBeUndefined();
	});

	test('reads the prefixes of the templates from the document context of the shapes graph', async () => {
		const { service } = createService();

		const results = await service.validateDocument(createContext());

		expect(results.map(result => result.expected)).toEqual(['https://example.org/plant#WaterPump']);
	});

	test('reads a shapes graph once per version', () => {
		const { service, store } = createService();

		const first = service.getShapes([SHAPE_GRAPH]);
		const second = service.getShapes([SHAPE_GRAPH]);

		expect(second).toBe(first);

		store.loadTurtle(SHAPES + '\n:Extra a sh:NodeShape .', SHAPE_GRAPH, false);

		const third = service.getShapes([SHAPE_GRAPH]);

		expect(third).not.toBe(first);
	});

	test('reports a collision when the expected IRI is described in another graph', async () => {
		const { service } = createService({
			other: '<https://example.org/plant#WaterPump> a <http://www.w3.org/2002/07/owl#Class> .',
		});

		const results = await service.validateDocument(createContext());

		expect(results).toHaveLength(1);
		expect(results[0]).toMatchObject({ code: 'IriCollision', severity: SH.Violation });
	});

	test('reports no collision with an IRI described only in a graph outside the workspace graph', async () => {
		const { service } = createService({
			other: '<https://example.org/plant#WaterPump> a <http://www.w3.org/2002/07/owl#Class> .',
			workspaceGraphs: [SHAPE_GRAPH],
		});

		const results = await service.validateDocument(createContext());

		expect(results.map(result => result.code)).toEqual(['NonconformingIri']);
	});

	test('reads the super classes of a type from the workspace graph only', async () => {
		const document = DOCUMENT.replace(':Pump a owl:Class', ':Pump a :Machine').replace(':Valve a owl:Class ; rdfs:label "Valve" .', '');
		const other = '<https://example.org/plant#Machine> <http://www.w3.org/2000/01/rdf-schema#subClassOf> <http://www.w3.org/2002/07/owl#Class> .';

		const included = await createService({ document, other }).service.validateDocument(createContext());
		const excluded = await createService({ document, other, workspaceGraphs: [SHAPE_GRAPH] }).service.validateDocument(createContext());

		expect(included.map(result => result.expected)).toEqual(['https://example.org/plant#WaterPump']);
		expect(excluded).toEqual([]);
	});

	test('reports a collision when the expected IRI is described in the document by statements the shapes do not read', async () => {
		const { service } = createService({
			document: DOCUMENT + '\n:WaterPump rdfs:comment "Taken." .',
		});

		const results = await service.validateDocument(createContext());

		expect(results.map(result => result.code)).toEqual(['IriCollision']);
	});

	test('gives the problems in the IRI shapes of a document that is a shapes graph', async () => {
		const shapes = SHAPES.replace('{rdfs:label|pascal}', '{rdfs:label|unknown}');
		const { service } = createService({ shapes });

		const problems = await service.getShapeProblems(createContext(SHAPE_GRAPH, {}));

		expect(problems.map(problem => problem.code)).toEqual(['InvalidIriTemplate']);
	});

	test('gives no problems for a document that is not a shapes graph', async () => {
		const shapes = SHAPES.replace('{rdfs:label|pascal}', '{rdfs:label|unknown}');
		const { service } = createService({ shapes, workspaceShapesGraphs: [] });

		expect(await service.getShapeProblems(createContext(SHAPE_GRAPH, {}))).toEqual([]);
	});
});

describe('IriShapeService value generation', () => {
	const VALUE_SHAPES = `
PREFIX mint: <https://w3id.org/mentor-vscode/mint#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX sh: <http://www.w3.org/ns/shacl#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX plant: <https://example.org/plant#>
PREFIX : <https://example.org/shapes#>

:EquipmentShape a sh:NodeShape ;
    sh:targetClass plant:Equipment ;
    sh:property [ sh:path skos:notation ; mint:value [ mint:lexicalForm "Q-{counter|4}" ] ] ;
    sh:property [ sh:path rdfs:comment ; mint:value [ mint:lexicalForm "{skos:notation} {rdfs:label}" ] ] ;
    sh:property [ sh:path rdfs:seeAlso ; sh:nodeKind sh:IRI ; mint:value [ mint:lexicalForm "https://example.org/docs/{$this}" ] ] .
`;

	const VALUE_DOCUMENT = `
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX : <https://example.org/plant#>

:Pump a :Equipment ; rdfs:label "Water pump" ; skos:notation "Q-0007" ; rdfs:seeAlso <https://example.org/docs/Pump> .
:Tank a :Vessel ; rdfs:label "Tank" .
`;

	/**
	 * The other graph of the workspace: the class hierarchy and a notation that takes a number.
	 */
	const OTHER = `
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX : <https://example.org/plant#>

:Vessel rdfs:subClassOf :Equipment .
:Old a :Equipment ; skos:notation "Q-0041" .
`;

	const PLANT = 'https://example.org/plant#';

	/**
	 * Builds the service over the value shapes, the document and the other graph, with the
	 * document's validation results.
	 * @param document The text of the document.
	 */
	async function createValueService(document = VALUE_DOCUMENT) {
		const { service } = createService({ shapes: VALUE_SHAPES, document, other: OTHER });
		const context = createContext();
		const results = await service.validateDocument(context);

		return { service, context, results };
	}

	/**
	 * Shows values as `‹property local name› ‹value›`, the way they read in a test.
	 * @param values The values.
	 */
	function show(values: readonly { predicate: string; value: { value: string } }[] | undefined): string[] {
		return (values ?? []).map(({ predicate, value }) => `${predicate.substring(predicate.search(/[^#/]*$/))} ${value.value}`);
	}

	test('indicates whether value shapes apply to a document', async () => {
		const { service, context } = await createValueService();

		expect(service.hasValueShapes(context)).toBe(true);
		expect(createService().service.hasValueShapes(createContext())).toBe(false);
	});

	test('mints the values of the properties without a value, with the class hierarchy and counters of the workspace graph', async () => {
		const { service, context } = await createValueService();
		const values = service.mintPendingValues(context);

		expect([...values.keys()]).toEqual([`${PLANT}Pump`, `${PLANT}Tank`]);
		expect(show(values.get(`${PLANT}Pump`))).toEqual(['comment Q-0007 Water pump']);
		expect(show(values.get(`${PLANT}Tank`))).toEqual(['notation Q-0042', 'seeAlso https://example.org/docs/Tank', 'comment Q-0042 Tank']);
	});

	test('generates the value of a pending counter with the next number of the workspace graph', async () => {
		const { service, context, results } = await createValueService();
		const pending = results.find(result => result.code === 'PendingValue' && result.focusNode?.value === `${PLANT}Tank` && result.valueShape?.path.endsWith('notation'));

		expect(pending).toBeDefined();
		expect(service.generateValue(context, pending!)?.value).toBe('Q-0042');
	});

	test('generates no value while the sources of its template are empty', async () => {
		const { service, context, results } = await createValueService();
		const pending = results.find(result => result.code === 'PendingValue' && result.focusNode?.value === `${PLANT}Tank` && result.valueShape?.path.endsWith('comment'));

		expect(pending).toBeDefined();
		expect(service.generateValue(context, pending!)).toBeUndefined();
	});

	test('gives the values that read the IRI of a renamed resource the values of its new IRI', async () => {
		const { service, context } = await createValueService();

		expect(show(service.getRenamedValues(context, `${PLANT}Pump`, `${PLANT}WaterPump`))).toEqual(['seeAlso https://example.org/docs/WaterPump']);
	});

	/**
	 * Gives where a result about a resource of the value document, and about a property if given,
	 * is shown, as `line:start-end`.
	 * @param resource The local name of the resource.
	 * @param path The IRI of the property, for a value result.
	 */
	function getResultRange(resource: string, path?: string): string | undefined {
		const { service } = createService({ shapes: VALUE_SHAPES, document: VALUE_DOCUMENT, other: OTHER });
		const document = createTurtleDocument('file:///w/ontology.ttl');
		const result = { code: path ? 'NonconformingValue' : 'NonconformingIri', focusNode: RdfDataFactory.namedNode(`${PLANT}${resource}`), severity: SH.Warning, message: '', valueShape: path ? { path } : undefined };

		document.parse(VALUE_DOCUMENT);

		const range = service.getResultRange(document, result as any);

		return range ? `${range.start.line}:${range.start.character}-${range.end.character}` : undefined;
	}

	test('places a value result on the objects of its property', () => {
		const line = VALUE_DOCUMENT.split('\n').findIndex(text => text.startsWith(':Pump'));
		const start = VALUE_DOCUMENT.split('\n')[line].indexOf('"Q-0007"');

		expect(getResultRange('Pump', 'http://www.w3.org/2004/02/skos/core#notation')).toBe(`${line}:${start}-${start + '"Q-0007"'.length}`);
	});

	test('places a result about a property without a value, or about the IRI, on the resource', () => {
		const line = VALUE_DOCUMENT.split('\n').findIndex(text => text.startsWith(':Tank'));

		expect(getResultRange('Tank', 'http://www.w3.org/2004/02/skos/core#notation')).toBe(`${line}:0-5`);
		expect(getResultRange('Tank')).toBe(`${line}:0-5`);
	});

	/**
	 * The value shapes with an IRI shape that names equipment after its label.
	 */
	const NAMING_SHAPES = VALUE_SHAPES.replace('sh:targetClass plant:Equipment ;', 'sh:targetClass plant:Equipment ;\n    mint:iri [ a mint:IriShape ; mint:localPart "{rdfs:label|pascal}" ] ;');

	/**
	 * A document with a nonconforming IRI, pending values and values that do not conform.
	 */
	const FIX_DOCUMENT = `
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX : <https://example.org/plant#>

:Pump a :Equipment ; rdfs:label "Water pump" ; skos:notation "Q-0007" ; rdfs:seeAlso <https://example.org/docs/Pump> .
:Tank a :Vessel ; rdfs:label "Tank" ; skos:notation "Q-0043" ; rdfs:comment "Q-0042 Tank" .
:Valve a :Equipment ; rdfs:label "Valve" ; skos:notation "X-1" .
`;

	/**
	 * Plans the fixes of the fix document, after validating it.
	 * @param subject The local name of the resource to fix; all when not given.
	 * @param other The other graph of the workspace.
	 * @returns Each fix as its resource, the IRI it is renamed to and its values, sorted by resource
	 * and value.
	 */
	async function planFixes(subject?: string, other = OTHER) {
		const { service } = createService({ shapes: NAMING_SHAPES, document: FIX_DOCUMENT, other });
		const context = createContext();

		await service.validateDocument(context);

		return service.planFixes(context, subject ? `${PLANT}${subject}` : undefined)
			.map(fix => [fix.subject.substring(PLANT.length), fix.newIri?.substring(PLANT.length), show(fix.values).sort()])
			.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
	}

	test('plans the fixes of all resources: renamed IRIs with the values that read them, values generated in reading order', async () => {
		expect(await planFixes()).toEqual([
			['Pump', 'WaterPump', ['comment Q-0007 Water pump', 'seeAlso https://example.org/docs/WaterPump']],
			['Tank', undefined, ['comment Q-0043 Tank', 'seeAlso https://example.org/docs/Tank']],
			['Valve', undefined, ['comment Q-0044 Valve', 'notation Q-0044', 'seeAlso https://example.org/docs/Valve']],
		]);
	});

	test('plans the fix of one resource', async () => {
		expect(await planFixes('Tank')).toEqual([
			['Tank', undefined, ['comment Q-0043 Tank', 'seeAlso https://example.org/docs/Tank']],
		]);
	});

	test('does not rename a resource to an IRI that is taken, and keeps the values that read its IRI', async () => {
		const fixes = await planFixes('Pump', `${OTHER}\n:WaterPump a :Equipment .`);

		expect(fixes).toEqual([
			['Pump', undefined, ['comment Q-0007 Water pump']],
		]);
	});

	test('keeps values that do not conform when a resource is renamed', async () => {
		const { service, context } = await createValueService(VALUE_DOCUMENT.replace('docs/Pump', 'docs/pump-manual'));

		expect(service.getRenamedValues(context, `${PLANT}Pump`, `${PLANT}WaterPump`)).toEqual([]);
	});
});
