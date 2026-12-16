import { OWL, RDF, RDFS, SH, Store } from '@faubulous/mentor-rdf';
import { Quad_Object, Quad_Subject } from '@rdfjs/types';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getListTerms, getObjectIris, hasStatement, isSubjectTerm } from '@src/utilities/store-statements';
import { PropertyExpectation } from './property-expectation';
import { mergeValueExpectations, ValueExpectation } from './value-expectation';

/**
 * The node kinds of SHACL that take resources.
 */
const RESOURCE_NODE_KINDS: ReadonlySet<string> = new Set([SH.IRI, SH.BlankNode, SH.BlankNodeOrIRI]);

/**
 * A SHACL property shape of a type: the predicate it is about, how often it occurs, where a form
 * places it, and what it says of the values.
 */
export interface PropertyShapeData extends Omit<PropertyExpectation, 'predicate' | 'sources'> {
	/**
	 * The IRI of the predicate of the shape, its `sh:path`.
	 */
	readonly path: string;
}

/**
 * Reads the SHACL property shapes that apply to resources of given types, from all graphs of the
 * store: those of the node shapes that target a type with `sh:targetClass`, or that are the class
 * themselves, and of the node shapes these name with `sh:node`. Only shapes whose path is a
 * predicate are read, and deactivated shapes are left out. Memoized until the store changes.
 */
export class PropertyShapeIndex {
	/**
	 * The version of the store the shapes were read at.
	 */
	private _version = -1;

	/**
	 * The property shapes of each set of types asked for.
	 */
	private readonly _shapes = new Map<string, readonly PropertyShapeData[]>();

	/**
	 * The classes that have a node shape, read once they are asked for.
	 */
	private _shapedClasses?: ReadonlySet<string>;

	/**
	 * Create an index.
	 * @param _store The store.
	 */
	constructor(private readonly _store: Store) { }

	/**
	 * Get the property shapes that apply to a resource of the given types, in the order of the
	 * types. The shapes of superclasses apply only where the superclasses are given.
	 * @param typeIris The types of the resource.
	 * @returns The shapes.
	 */
	getShapes(typeIris: readonly string[]): readonly PropertyShapeData[] {
		this._clearIfChanged();

		const key = typeIris.join('\n');
		let shapes = this._shapes.get(key);

		if (!shapes) {
			const nodeShapes = new Map<string, Quad_Subject>();

			for (const type of typeIris) {
				this._collectNodeShapes(type, nodeShapes);
			}

			shapes = Array.from(nodeShapes.values()).flatMap(shape => this._readPropertyShapes(shape));
			this._shapes.set(key, shapes);
		}

		return shapes;
	}

	/**
	 * Get the classes that have a node shape: those a shape targets with `sh:targetClass`, and the
	 * classes that are shapes themselves.
	 * @returns The IRIs of the classes.
	 */
	getShapedClasses(): ReadonlySet<string> {
		this._clearIfChanged();

		if (!this._shapedClasses) {
			const classes = new Set<string>();

			for (const quad of this._store.matchAll(undefined, null, RdfDataFactory.namedNode(SH.targetClass), null)) {
				if (quad.object.termType === 'NamedNode') {
					classes.add(quad.object.value);
				}
			}

			for (const quad of this._store.matchAll(undefined, null, RdfDataFactory.namedNode(RDF.type), RdfDataFactory.namedNode(SH.NodeShape))) {
				if (quad.subject.termType === 'NamedNode' && [RDFS.Class, OWL.Class].some(type => hasStatement(this._store, quad.subject, RDF.type, RdfDataFactory.namedNode(type)))) {
					classes.add(quad.subject.value);
				}
			}

			this._shapedClasses = classes;
		}

		return this._shapedClasses;
	}

	/**
	 * Forget what was read once the store changed.
	 */
	private _clearIfChanged(): void {
		if (this._version !== this._store.version) {
			this._version = this._store.version;
			this._shapes.clear();
			this._shapedClasses = undefined;
		}
	}

	/**
	 * Collect the active node shapes of a class: those that target it, the class itself where it is
	 * a shape, and those these name with `sh:node`.
	 * @param type The IRI of the class.
	 * @param nodeShapes The shapes collected so far, by their identity; added to.
	 */
	private _collectNodeShapes(type: string, nodeShapes: Map<string, Quad_Subject>): void {
		const typeNode = RdfDataFactory.namedNode(type);
		const pending: Quad_Subject[] = Array.from(this._store.matchAll(undefined, null, RdfDataFactory.namedNode(SH.targetClass), typeNode), quad => quad.subject);

		if (hasStatement(this._store, typeNode, RDF.type, RdfDataFactory.namedNode(SH.NodeShape))) {
			pending.push(typeNode);
		}

		while (pending.length > 0) {
			const shape = pending.shift()!;
			const key = `${shape.termType}:${shape.value}`;

			if (nodeShapes.has(key) || this._isDeactivated(shape)) {
				continue;
			}

			nodeShapes.set(key, shape);
			pending.push(...this._getSubjectObjects(shape, SH.node));
		}
	}

	/**
	 * Read the active property shapes of a node shape whose path is a predicate.
	 * @param shape The node shape.
	 * @returns The property shapes.
	 */
	private _readPropertyShapes(shape: Quad_Subject): PropertyShapeData[] {
		const shapes: PropertyShapeData[] = [];

		for (const node of this._getSubjectObjects(shape, SH.property)) {
			const [path] = getObjectIris(this._store, node, [SH.path]);

			if (path && !this._isDeactivated(node)) {
				shapes.push({
					path,
					minCount: this._getInteger(node, SH.minCount),
					maxCount: this._getInteger(node, SH.maxCount),
					order: this._getNumber(node, SH.order),
					group: getObjectIris(this._store, node, [SH.group])[0],
					name: this._getLiterals(node, SH.name)[0],
					values: this._readValues(node)
				});
			}
		}

		return shapes;
	}

	/**
	 * Read what a shape says about values, with the alternatives of its `sh:or` joined in.
	 * @param node The property shape, or an alternative of it.
	 * @returns The expectation.
	 */
	private _readValues(node: Quad_Subject): ValueExpectation {
		const datatypes = getObjectIris(this._store, node, [SH.datatype]);
		const classes = getObjectIris(this._store, node, [SH.class]);
		const nodeKinds = getObjectIris(this._store, node, [SH.nodeKind]);
		const members = this._getSubjectObjects(node, SH.in).flatMap(list => getListTerms(this._store, list));
		const languages = this._getSubjectObjects(node, SH.languageIn).flatMap(list => getListTerms(this._store, list)).flatMap(term => term.termType === 'Literal' ? [term.value] : []);
		const nodeShapes = getObjectIris(this._store, node, [SH.node]);

		const values: ValueExpectation = {
			kind: _getKind(datatypes, classes, nodeKinds, members, languages),
			datatypes,
			classes,
			members,
			languages,
			nodeShapes
		};

		const alternatives = this._getSubjectObjects(node, SH.or).flatMap(list => getListTerms(this._store, list)).flatMap(alternative => isSubjectTerm(alternative) ? [this._readValues(alternative)] : []);

		return alternatives.length > 0 ? mergeValueExpectations([values, mergeValueExpectations(alternatives)]) : values;
	}

	/**
	 * Indicate whether a shape is deactivated with `sh:deactivated true`.
	 * @param shape The shape.
	 * @returns `true` where it is.
	 */
	private _isDeactivated(shape: Quad_Subject): boolean {
		return this._getLiterals(shape, SH.deactivated).includes('true');
	}

	/**
	 * Get the values of a predicate of a subject that are IRIs or blank nodes.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate.
	 * @returns The values.
	 */
	private _getSubjectObjects(subject: Quad_Subject, predicate: string): Quad_Subject[] {
		const objects: Quad_Subject[] = [];

		for (const quad of this._store.matchAll(undefined, subject, RdfDataFactory.namedNode(predicate), null)) {
			if (isSubjectTerm(quad.object)) {
				objects.push(quad.object);
			}
		}

		return objects;
	}

	/**
	 * Get the lexical forms of the literal values of a predicate of a subject.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate.
	 * @returns The lexical forms.
	 */
	private _getLiterals(subject: Quad_Subject, predicate: string): string[] {
		const literals: string[] = [];

		for (const quad of this._store.matchAll(undefined, subject, RdfDataFactory.namedNode(predicate), null)) {
			if (quad.object.termType === 'Literal') {
				literals.push(quad.object.value);
			}
		}

		return literals;
	}

	/**
	 * Get the first numeric value of a predicate of a subject.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate.
	 * @returns The number, or `undefined` where it has none.
	 */
	private _getNumber(subject: Quad_Subject, predicate: string): number | undefined {
		return this._getLiterals(subject, predicate).map(Number).find(Number.isFinite);
	}

	/**
	 * Get the first value of a predicate of a subject that is a whole number of zero or more.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate.
	 * @returns The number, or `undefined` where it has none.
	 */
	private _getInteger(subject: Quad_Subject, predicate: string): number | undefined {
		return this._getLiterals(subject, predicate).map(Number).find(number => Number.isInteger(number) && number >= 0);
	}
}

/**
 * Tell whether the values of a shape are literals or resources: datatypes, languages and the node
 * kind of literals give literals; classes and the node kinds of IRIs and blank nodes resources;
 * members by their terms. Where these disagree, or none tells, the kind is left open.
 * @param datatypes The IRIs of its datatypes.
 * @param classes The IRIs of its classes.
 * @param nodeKinds The IRIs of its node kinds.
 * @param members The terms of its `sh:in`.
 * @param languages The tags of its `sh:languageIn`.
 * @returns The kind, or `undefined`.
 */
function _getKind(datatypes: readonly string[], classes: readonly string[], nodeKinds: readonly string[], members: readonly Quad_Object[], languages: readonly string[]): 'literal' | 'resource' | undefined {
	const kinds = new Set<'literal' | 'resource'>();

	if (datatypes.length > 0 || languages.length > 0 || nodeKinds.includes(SH.Literal)) {
		kinds.add('literal');
	}

	if (classes.length > 0 || nodeKinds.some(kind => RESOURCE_NODE_KINDS.has(kind))) {
		kinds.add('resource');
	}

	for (const member of members) {
		kinds.add(member.termType === 'Literal' ? 'literal' : 'resource');
	}

	const [kind] = kinds;

	return kinds.size === 1 ? kind : undefined;
}
