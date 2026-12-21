import { describe, expect, test } from 'vitest';
import type { Term } from '@rdfjs/types';
import { SH, Store } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf';
import { ShaclValidatorEngine } from '@src/services/validation/shacl-validator-engine';

const SHAPE_GRAPH = 'workspace:///shapes/plant.ttl';

const DATA_GRAPH = 'workspace:///plant.ttl';

const PREFIXES = `
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
PREFIX sh: <http://www.w3.org/ns/shacl#>
PREFIX ex: <https://example.org/plant#>
PREFIX : <https://example.org/shapes#>
`;

/**
 * Every shape fails for each of its focus nodes, so that the focus nodes of a validation
 * report are exactly the focus nodes the shapes validate.
 */
const SHAPES = `${PREFIXES}
ex:CentrifugalPump rdfs:subClassOf ex:Pump .

:PumpShape a sh:NodeShape ;
    sh:targetClass ex:Pump ;
    sh:datatype xsd:string ;
    sh:property [ sh:path ex:serialNumber ; sh:minCount 1 ] .

:ValveShape sh:targetNode ex:v1 ;
    sh:datatype xsd:string .

:PartShape a sh:NodeShape ;
    sh:targetSubjectsOf ex:partOf ;
    sh:datatype xsd:string .

:SystemShape a sh:NodeShape ;
    sh:targetObjectsOf ex:partOf ;
    sh:datatype xsd:string ;
    sh:node :NestedShape .

:NestedShape sh:property [ sh:path ex:name ; sh:minCount 1 ] .
`;

const DATA = `${PREFIXES}
ex:DataPump rdfs:subClassOf ex:Pump .

ex:p1 a ex:Pump .
ex:p2 a ex:CentrifugalPump .
ex:p3 a ex:DataPump .
ex:v1 ex:partOf ex:s1 .
`;

/**
 * Creates an engine over a store holding the shape graph and the data graph.
 */
function createEngine(): { engine: ShaclValidatorEngine; store: Store } {
	const store = new Store();

	store.loadTurtle(SHAPES, SHAPE_GRAPH, false);
	store.loadTurtle(DATA, DATA_GRAPH, false);

	return { engine: new ShaclValidatorEngine(store), store };
}

/**
 * Resolves the focus nodes of a shape and returns their values, sorted.
 */
async function getFocusNodeValues(shape: Term): Promise<string[]> {
	const { engine, store } = createEngine();
	const focusNodes = await engine.resolveFocusNodes([SHAPE_GRAPH], shape, store.getDataset([DATA_GRAPH], false));

	return focusNodes.map(term => term.value).sort();
}

/**
 * Gets the anonymous property shape of a node shape.
 */
function getPropertyShape(store: Store, nodeShape: string): Term {
	const quad = store.matchAll(SHAPE_GRAPH, RdfDataFactory.namedNode(nodeShape), RdfDataFactory.namedNode(SH.property), null, false).next().value;

	if (!quad) {
		throw new Error(`${nodeShape} has no property shape.`);
	}

	return quad.object;
}

const ex = (localName: string) => `https://example.org/plant#${localName}`;

const shape = (localName: string) => RdfDataFactory.namedNode(`https://example.org/shapes#${localName}`);

describe('ShaclValidatorEngine.resolveFocusNodes', () => {
	test('resolves sh:targetClass with the subclasses declared in the shapes graph only', async () => {
		// ex:DataPump is a subclass in the data graph, which shacl-engine does not follow.
		expect(await getFocusNodeValues(shape('PumpShape'))).toEqual([ex('p1'), ex('p2')]);
	});

	test('resolves sh:targetNode, sh:targetSubjectsOf and sh:targetObjectsOf', async () => {
		expect(await getFocusNodeValues(shape('ValveShape'))).toEqual([ex('v1')]);
		expect(await getFocusNodeValues(shape('PartShape'))).toEqual([ex('v1')]);
		expect(await getFocusNodeValues(shape('SystemShape'))).toEqual([ex('s1')]);
	});

	test('resolves a property shape through the node shape that references it by sh:property', async () => {
		const { engine, store } = createEngine();
		const propertyShape = getPropertyShape(store, 'https://example.org/shapes#PumpShape');
		const focusNodes = await engine.resolveFocusNodes([SHAPE_GRAPH], propertyShape, store.getDataset([DATA_GRAPH], false));

		expect(focusNodes.map(term => term.value).sort()).toEqual([ex('p1'), ex('p2')]);
	});

	test('does not follow shapes applied through sh:node', async () => {
		const { engine, store } = createEngine();
		const propertyShape = getPropertyShape(store, 'https://example.org/shapes#NestedShape');

		expect(await getFocusNodeValues(shape('NestedShape'))).toEqual([]);
		expect(await engine.resolveFocusNodes([SHAPE_GRAPH], propertyShape, store.getDataset([DATA_GRAPH], false))).toEqual([]);
	});

	test('resolves the focus nodes that a validation run reports', async () => {
		const { engine, store } = createEngine();
		const data = store.getDataset([DATA_GRAPH], false);
		const report = await engine.validate([SHAPE_GRAPH], data);
		const shapes = [shape('PumpShape'), shape('ValveShape'), shape('PartShape'), shape('SystemShape'), getPropertyShape(store, 'https://example.org/shapes#PumpShape')];

		for (const term of shapes) {
			const reported = report.results.filter(result => result.sourceShape === term.value).map(result => result.focusNode);
			const resolved = await engine.resolveFocusNodes([SHAPE_GRAPH], term, data);

			expect(reported.length).toBeGreaterThan(0);
			expect(resolved.map(focusNode => focusNode.value).sort()).toEqual([...new Set(reported)].sort());
		}
	});

	test('leaves the shapes of later validation runs unchanged', async () => {
		const { engine, store } = createEngine();
		const data = store.getDataset([DATA_GRAPH], false);
		const before = await engine.validate([SHAPE_GRAPH], data);

		await engine.resolveFocusNodes([SHAPE_GRAPH], getPropertyShape(store, 'https://example.org/shapes#NestedShape'), data);

		const after = await engine.validate([SHAPE_GRAPH], data);

		expect(after.results.length).toBe(before.results.length);
	});
});
