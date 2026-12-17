import * as rdfjs from '@rdfjs/types';
import { DataFactory } from 'rdf-data-factory';
import { TermKey } from './term-key';

const factory = new DataFactory();

const RDF_TYPE = factory.namedNode('http://www.w3.org/1999/02/22-rdf-syntax-ns#type');
const RDFS_CLASS = factory.namedNode('http://www.w3.org/2000/01/rdf-schema#Class');
const RDFS_SUB_CLASS_OF = factory.namedNode('http://www.w3.org/2000/01/rdf-schema#subClassOf');
const SH_NODE_SHAPE = factory.namedNode('http://www.w3.org/ns/shacl#NodeShape');
const SH_PROPERTY_SHAPE = factory.namedNode('http://www.w3.org/ns/shacl#PropertyShape');
const SH_TARGET = factory.namedNode('http://www.w3.org/ns/shacl#target');
const SH_TARGET_CLASS = factory.namedNode('http://www.w3.org/ns/shacl#targetClass');
const SH_TARGET_NODE = factory.namedNode('http://www.w3.org/ns/shacl#targetNode');
const SH_TARGET_SUBJECTS_OF = factory.namedNode('http://www.w3.org/ns/shacl#targetSubjectsOf');
const SH_TARGET_OBJECTS_OF = factory.namedNode('http://www.w3.org/ns/shacl#targetObjectsOf');

/**
 * The target declarations of one shape.
 */
export interface ShapeTargets {
	/**
	 * The shape.
	 */
	term: rdfjs.Term;

	/**
	 * The declared target classes.
	 */
	classes: rdfjs.Term[];

	/**
	 * The declared target nodes.
	 */
	nodes: rdfjs.Term[];

	/**
	 * The predicates of `sh:targetSubjectsOf`.
	 */
	subjectsOf: rdfjs.Term[];

	/**
	 * The predicates of `sh:targetObjectsOf`.
	 */
	objectsOf: rdfjs.Term[];

	/**
	 * The types of the shape in the shapes graph, for implicit class targets.
	 */
	shapeTypes: rdfjs.Term[];
}

/**
 * A (shape, focus node) pair found by target resolution.
 */
export interface TargetPair {
	/**
	 * The index of the shape in {@link TargetResolver.shapes}.
	 */
	shapeIndex: number;

	/**
	 * The focus node.
	 */
	focusNode: rdfjs.Term;
}

/**
 * Mentor's own target resolution: finds the focus nodes of each shape among the
 * resources a document describes, reading types and the class hierarchy
 * (`rdfs:subClassOf*`) from the data graph, not from the shapes graph.
 */
export class TargetResolver {
	/**
	 * The shapes with target declarations, explicit or implicit.
	 */
	readonly shapes: ShapeTargets[] = [];

	/**
	 * The shapes with SPARQL-based targets (`sh:target`), which are not supported.
	 */
	readonly unsupportedShapes: rdfjs.Term[] = [];

	private _shapesByClass = new Map<string, number[]>();

	private _targetedClasses = new Map<string, rdfjs.Term>();

	private readonly _shapesByTargetNode = new Map<string, number[]>();

	private readonly _shapesBySubjectsOf = new Map<string, { predicate: rdfjs.Term; shapes: number[] }>();

	private readonly _shapesByObjectsOf = new Map<string, { predicate: rdfjs.Term; shapes: number[] }>();

	/**
	 * Reads the target declarations of the shapes graph.
	 * @param shapesGraph The shapes graph.
	 */
	constructor(private readonly _shapesGraph: rdfjs.DatasetCore) {
		for (const quad of _shapesGraph.match(null, SH_TARGET)) {
			this.unsupportedShapes.push(quad.subject);
		}

		for (const shape of this._collectShapeTerms().values()) {
			this._addShape(shape);
		}
	}

	/**
	 * The shapes that read the predicate by `sh:targetObjectsOf`, by predicate IRI.
	 */
	get objectsOfPredicates(): Set<string> {
		return new Set(this._shapesByObjectsOf.keys());
	}

	/**
	 * Computes the classes whose instances each shape targets, from the class
	 * hierarchy in the data graph. Called on start and after a change of the
	 * hierarchy.
	 * @param data The data graph.
	 */
	updateHierarchy(data: rdfjs.DatasetCore): void {
		const classTypes = this._collectSubclasses([data, this._shapesGraph], [RDFS_CLASS]);
		const closures = new Map<string, rdfjs.Term[]>();

		this._shapesByClass = new Map();
		this._targetedClasses = new Map();

		for (const [index, shape] of this.shapes.entries()) {
			const roots = [...shape.classes];

			if (shape.shapeTypes.some(type => classTypes.has(TermKey.of(type)))) {
				roots.push(shape.term);
			}

			const classKeys = new Set<string>();

			for (const root of roots) {
				const rootKey = TermKey.of(root);

				if (!closures.has(rootKey)) {
					closures.set(rootKey, [...this._collectSubclasses([data], [root]).values()]);
				}

				for (const subclass of closures.get(rootKey)!) {
					classKeys.add(TermKey.of(subclass));
					this._targetedClasses.set(TermKey.of(subclass), subclass);
				}
			}

			for (const classKey of classKeys) {
				this._push(this._shapesByClass, classKey, index);
			}
		}
	}

	/**
	 * Returns the instances of every class some shape targets, as the data graph is now.
	 * @param data The data graph.
	 * @returns The instances by key.
	 */
	getInstancesOfTargetedClasses(data: rdfjs.DatasetCore): Map<string, rdfjs.Term> {
		const instances = new Map<string, rdfjs.Term>();

		for (const targetedClass of this._targetedClasses.values()) {
			for (const quad of data.match(null, RDF_TYPE, targetedClass)) {
				instances.set(TermKey.of(quad.subject), quad.subject);
			}
		}

		return instances;
	}

	/**
	 * Returns the `rdfs:subClassOf` statements of the data graph.
	 * @param data The data graph.
	 * @returns The statements.
	 */
	getSubclassStatements(data: rdfjs.DatasetCore): rdfjs.Quad[] {
		return [...data.match(null, RDFS_SUB_CLASS_OF, null)];
	}

	/**
	 * Resolves the (shape, focus node) pairs of a document: class targets and
	 * target nodes among the subjects it describes (types read from the data
	 * graph), and the subjects or objects of its statements for
	 * `sh:targetSubjectsOf` and `sh:targetObjectsOf`.
	 * @param data The data graph.
	 * @param documentQuads The asserted statements of the document.
	 * @param includeUndescribedTargetNodes Whether target nodes the document does not describe are focus nodes too.
	 * @returns The pairs; the same pair may occur more than once.
	 */
	resolveDocument(data: rdfjs.DatasetCore, documentQuads: Iterable<rdfjs.Quad>, includeUndescribedTargetNodes = false): TargetPair[] {
		const pairs: TargetPair[] = [];
		const subjects = new Map<string, rdfjs.Term>();

		for (const quad of documentQuads) {
			const subjectKey = TermKey.of(quad.subject);

			if (!subjects.has(subjectKey)) {
				subjects.set(subjectKey, quad.subject);
			}

			this._addPairs(pairs, this._shapesBySubjectsOf.get(quad.predicate.value)?.shapes, quad.subject);
			this._addPairs(pairs, this._shapesByObjectsOf.get(quad.predicate.value)?.shapes, quad.object);
		}

		for (const [subjectKey, subject] of subjects) {
			for (const typeQuad of data.match(subject, RDF_TYPE, null)) {
				this._addPairs(pairs, this._shapesByClass.get(TermKey.of(typeQuad.object)), subject);
			}

			this._addPairs(pairs, this._shapesByTargetNode.get(subjectKey), subject);
		}

		if (includeUndescribedTargetNodes) {
			this._addUndescribedTargetNodes(pairs, subjects);
		}

		return pairs;
	}

	/**
	 * Returns the shapes that target a node, as the data graph is now.
	 * @param data The data graph.
	 * @param node The node.
	 * @returns The indexes of the shapes.
	 */
	getShapesOfNode(data: rdfjs.DatasetCore, node: rdfjs.Term): Set<number> {
		const shapes = new Set<number>(this._shapesByTargetNode.get(TermKey.of(node)) ?? []);

		for (const typeQuad of data.match(node, RDF_TYPE, null)) {
			this._shapesByClass.get(TermKey.of(typeQuad.object))?.forEach(index => shapes.add(index));
		}

		for (const { predicate, shapes: indexes } of this._shapesBySubjectsOf.values()) {
			if (this._isNonEmpty(data.match(node, predicate, null))) {
				indexes.forEach(index => shapes.add(index));
			}
		}

		for (const { predicate, shapes: indexes } of this._shapesByObjectsOf.values()) {
			if (this._isNonEmpty(data.match(null, predicate, node))) {
				indexes.forEach(index => shapes.add(index));
			}
		}

		return shapes;
	}

	/**
	 * Collects the shapes with target declarations or that may have an implicit
	 * class target (typed as a shape and with another type).
	 * @returns The shape terms by key.
	 */
	private _collectShapeTerms(): Map<string, rdfjs.Term> {
		const shapes = new Map<string, rdfjs.Term>();
		const targetPredicates = [SH_TARGET_CLASS, SH_TARGET_NODE, SH_TARGET_SUBJECTS_OF, SH_TARGET_OBJECTS_OF];

		for (const predicate of targetPredicates) {
			for (const quad of this._shapesGraph.match(null, predicate, null)) {
				shapes.set(TermKey.of(quad.subject), quad.subject);
			}
		}

		for (const shapeType of [SH_NODE_SHAPE, SH_PROPERTY_SHAPE]) {
			for (const quad of this._shapesGraph.match(null, RDF_TYPE, shapeType)) {
				if (this._getObjects(quad.subject, RDF_TYPE).length > 1) {
					shapes.set(TermKey.of(quad.subject), quad.subject);
				}
			}
		}

		return shapes;
	}

	/**
	 * Adds a shape and indexes its target nodes and target predicates.
	 * @param term The shape.
	 */
	private _addShape(term: rdfjs.Term): void {
		const shape: ShapeTargets = {
			term,
			classes: this._getObjects(term, SH_TARGET_CLASS),
			nodes: this._getObjects(term, SH_TARGET_NODE),
			subjectsOf: this._getObjects(term, SH_TARGET_SUBJECTS_OF),
			objectsOf: this._getObjects(term, SH_TARGET_OBJECTS_OF),
			shapeTypes: this._getObjects(term, RDF_TYPE)
		};
		const index = this.shapes.push(shape) - 1;

		for (const node of shape.nodes) {
			this._push(this._shapesByTargetNode, TermKey.of(node), index);
		}

		for (const predicate of shape.subjectsOf) {
			this._pushPredicate(this._shapesBySubjectsOf, predicate, index);
		}

		for (const predicate of shape.objectsOf) {
			this._pushPredicate(this._shapesByObjectsOf, predicate, index);
		}
	}

	/**
	 * Adds the target nodes the document does not describe.
	 * @param pairs The pairs to add to.
	 * @param subjects The subjects the document describes, by key.
	 */
	private _addUndescribedTargetNodes(pairs: TargetPair[], subjects: Map<string, rdfjs.Term>): void {
		for (const [index, shape] of this.shapes.entries()) {
			for (const node of shape.nodes) {
				if (!subjects.has(TermKey.of(node))) {
					pairs.push({ shapeIndex: index, focusNode: node });
				}
			}
		}
	}

	/**
	 * Collects the classes that are subclasses of the roots, reflexively and
	 * transitively, guarding against cycles.
	 * @param datasets The graphs to read `rdfs:subClassOf` from.
	 * @param roots The root classes.
	 * @returns The classes by key, the roots included.
	 */
	private _collectSubclasses(datasets: rdfjs.DatasetCore[], roots: rdfjs.Term[]): Map<string, rdfjs.Term> {
		const found = new Map<string, rdfjs.Term>();
		const pending = [...roots];

		while (pending.length > 0) {
			const current = pending.pop()!;
			const key = TermKey.of(current);

			if (found.has(key)) {
				continue;
			}

			found.set(key, current);

			for (const dataset of datasets) {
				for (const quad of dataset.match(null, RDFS_SUB_CLASS_OF, current)) {
					pending.push(quad.subject);
				}
			}
		}

		return found;
	}

	/**
	 * Returns the objects of a subject and predicate in the shapes graph.
	 */
	private _getObjects(subject: rdfjs.Term, predicate: rdfjs.Term): rdfjs.Term[] {
		return [...this._shapesGraph.match(subject, predicate, null)].map(quad => quad.object);
	}

	/**
	 * Adds a pair per shape for a focus node.
	 */
	private _addPairs(pairs: TargetPair[], shapes: number[] | undefined, focusNode: rdfjs.Term): void {
		if (!shapes) {
			return;
		}

		for (const shapeIndex of shapes) {
			pairs.push({ shapeIndex, focusNode });
		}
	}

	/**
	 * Adds a shape index to a list in a map, once.
	 */
	private _push(map: Map<string, number[]>, key: string, index: number): void {
		const list = map.get(key);

		if (!list) {
			map.set(key, [index]);
		} else if (!list.includes(index)) {
			list.push(index);
		}
	}

	/**
	 * Adds a shape index to the shapes of a target predicate.
	 */
	private _pushPredicate(map: Map<string, { predicate: rdfjs.Term; shapes: number[] }>, predicate: rdfjs.Term, index: number): void {
		const entry = map.get(predicate.value);

		if (entry) {
			entry.shapes.push(index);
		} else {
			map.set(predicate.value, { predicate, shapes: [index] });
		}
	}

	/**
	 * Indicates whether a match found anything.
	 */
	private _isNonEmpty(dataset: rdfjs.DatasetCore): boolean {
		for (const _quad of dataset) {
			return true;
		}

		return false;
	}
}
