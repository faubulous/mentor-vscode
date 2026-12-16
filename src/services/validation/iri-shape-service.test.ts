import { describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';
import { Store, VocabularyRepository } from '@faubulous/mentor-rdf';
import { IriShapeService } from '@src/services/validation/iri-shape-service';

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
	};
}

describe('IriShapeService', () => {
	test('reports an IRI that does not follow its IRI shape, with the expected IRI', async () => {
		const { service } = createService();

		const reports = await service.checkDocument(createContext());

		expect(reports).toHaveLength(1);
		expect(reports[0]).toMatchObject({
			code: 'iri-nonconforming',
			severity: 'warning',
			expected: 'https://example.org/plant#WaterPump',
		});
		expect(reports[0].subject?.value).toBe('https://example.org/plant#Pump');
	});

	test('keeps the reports of the last check of a document', async () => {
		const { service } = createService();
		const context = createContext();

		await service.checkDocument(context);

		expect(service.getReports(context.uri.toString())).toHaveLength(1);

		service.clearReports(context.uri.toString());

		expect(service.getReports(context.uri.toString())).toHaveLength(0);
	});

	test('checks nothing when no profile matches the document', async () => {
		const { service } = createService({ shapeGraphs: [] });

		expect(await service.checkDocument(createContext())).toEqual([]);
	});

	test('reads the prefixes of the templates from the source of a shape graph without a document', async () => {
		const { service, readShapeSource } = createService();

		await service.checkDocument(createContext());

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

		const reports = await service.checkDocument(createContext());

		expect(reports).toHaveLength(1);
		expect(reports[0]).toMatchObject({ code: 'iri-collision', severity: 'error' });
	});

	test('reports a collision when the expected IRI is described in the document by statements the shapes do not read', async () => {
		const { service } = createService({
			document: DOCUMENT + '\n:WaterPump rdfs:comment "Taken." .',
		});

		const reports = await service.checkDocument(createContext());

		expect(reports.map(report => report.code)).toEqual(['iri-collision']);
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
