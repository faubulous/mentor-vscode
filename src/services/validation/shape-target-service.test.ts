import { describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';
import type { Term } from '@rdfjs/types';
import { SH, Store } from '@faubulous/mentor-rdf';
import { RangeIndex } from '@src/utilities/range-index';
import { RdfDataFactory } from '@src/utilities/rdf';
import { ShaclValidatorEngine } from '@src/services/validation/shacl-validator-engine';
import { ShapeTargetService } from '@src/services/validation/shape-target-service';

const SHAPE_GRAPH = 'workspace:///shapes/plant.ttl';

const DATA_GRAPH = 'workspace:///plant.ttl';

const OTHER_GRAPH = 'workspace:///other.ttl';

const SHAPES = `
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX sh: <http://www.w3.org/ns/shacl#>
PREFIX ex: <https://example.org/plant#>
PREFIX : <https://example.org/shapes#>

ex:CentrifugalPump rdfs:subClassOf ex:Pump .

:PumpShape a sh:NodeShape ;
    sh:targetClass ex:Pump ;
    sh:property [ sh:path ex:serialNumber ; sh:minCount 1 ] .

:ValveShape sh:targetNode ex:v1 .
`;

const DATA = `
PREFIX ex: <https://example.org/plant#>

ex:p2 a ex:CentrifugalPump .
ex:p1 a ex:Pump .
ex:v1 ex:partOf ex:s1 .
`;

const OTHER = `
PREFIX ex: <https://example.org/plant#>

ex:p9 a ex:Pump .
`;

const SHAPE_URI = vscode.Uri.parse('file:///workspace/shapes/plant.ttl');

const DATA_URI = vscode.Uri.parse('file:///workspace/plant.ttl');

const OTHER_URI = vscode.Uri.parse('file:///workspace/other.ttl');

const PUMP_SHAPE = RdfDataFactory.namedNode('https://example.org/shapes#PumpShape');

const ex = (localName: string) => `https://example.org/plant#${localName}`;

/**
 * Creates a document context over a graph of the store, with the given subject and
 * reference positions as `[key, line]` pairs.
 */
function createContext(uri: vscode.Uri, graph: string, subjects: [string, number][], references: [string, number][] = []) {
	const toIndex = (entries: [string, number][]) => {
		const index = new RangeIndex();

		for (const [key, line] of entries) {
			index.add(key, { start: { line, character: 0 }, end: { line, character: 5 } });
		}

		return index;
	};

	return {
		uri,
		graphs: [graph],
		subjects: toIndex(subjects),
		references: toIndex(references),
		getResourceLabel: (iri: string) => ({ value: iri.split(/[#/]/).pop() ?? iri }),
	};
}

/**
 * Creates the service over a store with a shape document, a data document matched by
 * the profile and another document that it does not match.
 */
function createService(options: { referenced?: string[]; exceedsMaxGraphSize?: boolean } = {}) {
	const store = new Store();

	store.loadTurtle(SHAPES, SHAPE_GRAPH, false);
	store.loadTurtle(DATA, DATA_GRAPH, false);
	store.loadTurtle(OTHER, OTHER_GRAPH, false);

	const propertyShape = store.matchAll(SHAPE_GRAPH, PUMP_SHAPE, RdfDataFactory.namedNode(SH.property), null, false).next().value!.object;
	const engine = new ShaclValidatorEngine(store);

	const shapeContext = createContext(SHAPE_URI, SHAPE_GRAPH, [
		['https://example.org/plant#CentrifugalPump', 5],
		[PUMP_SHAPE.value, 7],
		[propertyShape.value, 9],
		['https://example.org/shapes#ValveShape', 11],
	]);

	// ex:s1 is only an object in the document, so it is placed at its reference.
	const dataContext = createContext(DATA_URI, DATA_GRAPH, [[ex('p2'), 3], [ex('p1'), 4], [ex('v1'), 5]], [[ex('s1'), 5]]);
	const otherContext = createContext(OTHER_URI, OTHER_GRAPH, [[ex('p9'), 3]]);

	const contextChanged = new vscode.EventEmitter<unknown>();
	const shapeGraphsChanged = new vscode.EventEmitter<void>();

	const contextService = {
		contexts: {
			[SHAPE_URI.toString()]: shapeContext,
			[DATA_URI.toString()]: dataContext,
			[OTHER_URI.toString()]: otherContext,
		} as Record<string, any>,
		onDidChangeDocumentContext: contextChanged.event,
	};

	const validationService = {
		getValidationSettings: () => ({ profiles: { plant: { shapes: options.referenced ?? [SHAPE_GRAPH] } } }),
		getEffectiveShapeGraphs: (uri: vscode.Uri) => uri.toString() === DATA_URI.toString() ? [SHAPE_GRAPH] : [],
		resolveFocusNodes: vi.fn((context: { graphs: string[] }, shape: Term) => engine.resolveFocusNodes([SHAPE_GRAPH], shape, store.getDataset(context.graphs, false))),
		exceedsMaxGraphSize: () => options.exceedsMaxGraphSize ?? false,
	};

	const indexer = { waitForIndexed: vi.fn(async () => undefined) };
	const fileService = { files: [SHAPE_URI, DATA_URI, OTHER_URI] };
	const shapeGraphService = { onDidChangeShapeGraphs: shapeGraphsChanged.event };

	const service = new ShapeTargetService(store, contextService as any, indexer as any, fileService as any, validationService as any, shapeGraphService as any);

	return { service, shapeContext, propertyShape, validationService, indexer, contextChanged };
}

describe('ShapeTargetService', () => {
	describe('getShapes', () => {
		test('finds typed node shapes, shapes with targets and anonymous property shapes', () => {
			const { service, shapeContext, propertyShape } = createService();
			const shapes = service.getShapes(shapeContext as any);

			expect(shapes.map(shape => ({ value: shape.term.value, isPropertyShape: shape.isPropertyShape, label: shape.label, line: shape.ranges[0].start.line }))).toEqual([
				{ value: PUMP_SHAPE.value, isPropertyShape: false, label: 'PumpShape', line: 7 },
				{ value: propertyShape.value, isPropertyShape: true, label: '[ sh:path serialNumber ]', line: 9 },
				{ value: 'https://example.org/shapes#ValveShape', isPropertyShape: false, label: 'ValveShape', line: 11 },
			]);
			expect(shapes[1].term.termType).toBe('BlankNode');
		});
	});

	describe('getProfileShapeGraphs', () => {
		test('returns the graphs of a document that a profile includes', () => {
			const { service, shapeContext } = createService();

			expect(service.getProfileShapeGraphs(shapeContext as any)).toEqual([SHAPE_GRAPH]);
		});

		test('returns nothing for a shape document that no profile includes', () => {
			const { service, shapeContext } = createService({ referenced: ['workspace:///shapes/other.ttl'] });

			expect(service.getProfileShapeGraphs(shapeContext as any)).toEqual([]);
		});
	});

	describe('getTargetFiles', () => {
		test('lists the focus nodes in the documents validated against the shape graph, in document order', async () => {
			const { service } = createService();
			const files = await service.getTargetFiles(SHAPE_GRAPH, PUMP_SHAPE);

			expect(files.map(file => file.uri.toString())).toEqual([DATA_URI.toString()]);
			expect(files[0].targets.map(target => [target.label, target.location.range.start.line])).toEqual([['p2', 3], ['p1', 4]]);
			expect(files[0].exceedsMaxGraphSize).toBe(false);
		});

		test('lists the focus nodes of a property shape through its node shape', async () => {
			const { service, propertyShape } = createService();
			const files = await service.getTargetFiles(SHAPE_GRAPH, propertyShape);

			expect(files[0].targets.map(target => target.label)).toEqual(['p2', 'p1']);
		});

		test('places a focus node that is no subject at its first reference', async () => {
			const { service } = createService();
			const shape = RdfDataFactory.namedNode('https://example.org/shapes#ValveShape');
			const files = await service.getTargetFiles(SHAPE_GRAPH, shape);

			expect(files[0].targets.map(target => [target.label, target.location.range.start.line])).toEqual([['v1', 5]]);
		});

		test('marks documents that automatic validation skips as too large', async () => {
			const { service } = createService({ exceedsMaxGraphSize: true });
			const files = await service.getTargetFiles(SHAPE_GRAPH, PUMP_SHAPE);

			expect(files[0].exceedsMaxGraphSize).toBe(true);
		});

		test('waits for the workspace index before resolving', async () => {
			const { service, indexer, validationService } = createService();
			let finishIndexing: () => void = () => undefined;

			indexer.waitForIndexed.mockImplementation(() => new Promise<undefined>(resolve => finishIndexing = () => resolve(undefined)));

			const files = service.getTargetFiles(SHAPE_GRAPH, PUMP_SHAPE);

			await Promise.resolve();
			expect(validationService.resolveFocusNodes).not.toHaveBeenCalled();

			finishIndexing();

			expect(await files).toHaveLength(1);
		});

		test('reuses the targets until a document changes', async () => {
			const { service, validationService, contextChanged } = createService();
			const changed = vi.fn();

			service.onDidChangeTargets(changed);

			await service.getTargetFiles(SHAPE_GRAPH, PUMP_SHAPE);
			await service.getTargetFiles(SHAPE_GRAPH, PUMP_SHAPE);

			expect(validationService.resolveFocusNodes).toHaveBeenCalledTimes(1);

			contextChanged.fire(undefined);
			await service.getTargetFiles(SHAPE_GRAPH, PUMP_SHAPE);

			expect(changed).toHaveBeenCalledTimes(1);
			expect(validationService.resolveFocusNodes).toHaveBeenCalledTimes(2);
		});
	});
});
