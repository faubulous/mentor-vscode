import { OWL, RDFS, Store } from '@faubulous/mentor-rdf';
import { Quad_Object, Quad_Subject } from '@rdfjs/types';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getListTerms, isDatatype, isSubjectTerm } from '@src/utilities/store-statements';
import { PropertyExpectation } from './property-expectation';
import { createMemberExpectation, EMPTY_VALUE_EXPECTATION, mergeValueExpectations, ValueExpectation } from './value-expectation';

/**
 * The classes and data ranges every value is in, which tell nothing about the values.
 */
const GENERAL_RANGES: ReadonlySet<string> = new Set([OWL.Thing, RDFS.Resource, RDFS.Literal]);

/**
 * The predicates of a restriction that name the class or data range of the values.
 */
const RANGE_PREDICATES: readonly string[] = [OWL.allValuesFrom, OWL.someValuesFrom, OWL.onClass, OWL.onDataRange];

/**
 * An OWL restriction of a class on a property: how often the property occurs on its instances and
 * what its values are.
 */
export interface ClassRestrictionData extends Omit<PropertyExpectation, 'predicate' | 'sources' | 'order' | 'group' | 'name'> {
	/**
	 * The IRI of the restricted property, its `owl:onProperty`.
	 */
	readonly property: string;
}

/**
 * Reads the OWL restrictions of classes from all graphs of the store: the anonymous superclasses
 * and equivalent classes with an `owl:onProperty`, also inside an `owl:intersectionOf`. This keeps
 * the class a restriction belongs to, which a reasoner loses where it turns restrictions into
 * ranges of the properties. Memoized until the store changes.
 */
export class ClassRestrictionService {
	/**
	 * The version of the store the restrictions were read at.
	 */
	private _version = -1;

	/**
	 * The restrictions of each class asked for.
	 */
	private readonly _restrictions = new Map<string, readonly ClassRestrictionData[]>();

	/**
	 * Create a service.
	 * @param _store The store.
	 */
	constructor(private readonly _store: Store) { }

	/**
	 * Get the restrictions a class states itself; those of its superclasses are asked of them.
	 * @param classIri The IRI of the class.
	 * @returns The restrictions, in the order they were read.
	 */
	getRestrictions(classIri: string): readonly ClassRestrictionData[] {
		if (this._version !== this._store.version) {
			this._version = this._store.version;
			this._restrictions.clear();
		}

		let restrictions = this._restrictions.get(classIri);

		if (!restrictions) {
			restrictions = this._getRestrictionNodes(classIri).flatMap(node => this._readRestriction(node) ?? []);
			this._restrictions.set(classIri, restrictions);
		}

		return restrictions;
	}

	/**
	 * Get the restrictions among the superclasses and equivalent classes of a class, and among the
	 * members of their intersections.
	 * @param classIri The IRI of the class.
	 * @returns The nodes of the restrictions.
	 */
	private _getRestrictionNodes(classIri: string): Quad_Subject[] {
		const subject = RdfDataFactory.namedNode(classIri);
		const expressions = [RDFS.subClassOf, OWL.equivalentClass].flatMap(predicate => this._getObjects(subject, predicate)).filter(isSubjectTerm);
		const nodes: Quad_Subject[] = [];

		for (const expression of expressions) {
			const members = this._getObjects(expression, OWL.intersectionOf).flatMap(list => getListTerms(this._store, list));

			for (const node of [expression, ...members.filter(isSubjectTerm)]) {
				if (this._getObjects(node, OWL.onProperty).length > 0) {
					nodes.push(node);
				}
			}
		}

		return nodes;
	}

	/**
	 * Read a restriction on a property that is named by an IRI.
	 * @param node The restriction.
	 * @returns The restriction, or `undefined` where its property is no IRI, such as an inverse.
	 */
	private _readRestriction(node: Quad_Subject): ClassRestrictionData | undefined {
		const property = this._getObjects(node, OWL.onProperty).find(term => term.termType === 'NamedNode');

		if (!property) {
			return undefined;
		}

		const exact = this._getCount(node, [OWL.cardinality]);
		const exactQualified = this._getCount(node, [OWL.qualifiedCardinality]);
		const minimum = this._getCount(node, [OWL.minCardinality, OWL.minQualifiedCardinality]);
		const someValues = this._getObjects(node, OWL.someValuesFrom).length > 0 || this._getObjects(node, OWL.hasValue).length > 0;
		const minCounts = [exact, exactQualified, minimum, someValues ? 1 : undefined].filter(count => count !== undefined);

		return {
			property: property.value,
			minCount: minCounts.length > 0 ? Math.max(...minCounts) : undefined,
			maxCount: exact ?? this._getCount(node, [OWL.maxCardinality]),
			values: this._readValues(node)
		};
	}

	/**
	 * Read what a restriction says about the values: the classes and data ranges of its
	 * `owl:allValuesFrom`, `owl:someValuesFrom`, `owl:onClass` and `owl:onDataRange`, the members
	 * of unions and enumerations among them, and its `owl:hasValue`.
	 * @param node The restriction.
	 * @returns The expectation.
	 */
	private _readValues(node: Quad_Subject): ValueExpectation {
		const expectations: ValueExpectation[] = [];

		for (const range of RANGE_PREDICATES.flatMap(predicate => this._getObjects(node, predicate))) {
			expectations.push(this._readRange(range));
		}

		for (const value of this._getObjects(node, OWL.hasValue)) {
			expectations.push(createMemberExpectation([value]));
		}

		return expectations.length > 0 ? mergeValueExpectations(expectations) : EMPTY_VALUE_EXPECTATION;
	}

	/**
	 * Read what a class or data range of a restriction says about the values: a datatype gives
	 * literals of it, a class resources of it, a union what its members say, and an enumeration its
	 * members.
	 * @param range The class or data range.
	 * @returns The expectation.
	 */
	private _readRange(range: Quad_Object): ValueExpectation {
		if (range.termType === 'NamedNode') {
			if (range.value === RDFS.Literal) {
				return { ...EMPTY_VALUE_EXPECTATION, kind: 'literal' };
			}

			if (GENERAL_RANGES.has(range.value)) {
				return EMPTY_VALUE_EXPECTATION;
			}

			if (isDatatype(this._store, range.value)) {
				return { ...EMPTY_VALUE_EXPECTATION, kind: 'literal', datatypes: [range.value] };
			}

			return { ...EMPTY_VALUE_EXPECTATION, kind: 'resource', classes: [range.value] };
		}

		if (range.termType !== 'BlankNode') {
			return EMPTY_VALUE_EXPECTATION;
		}

		const unionMembers = this._getObjects(range, OWL.unionOf).flatMap(list => getListTerms(this._store, list));

		if (unionMembers.length > 0) {
			return mergeValueExpectations(unionMembers.map(member => this._readRange(member)));
		}

		const enumeration = this._getObjects(range, OWL.oneOf).flatMap(list => getListTerms(this._store, list));

		return enumeration.length > 0 ? createMemberExpectation(enumeration) : EMPTY_VALUE_EXPECTATION;
	}

	/**
	 * Get the first count of a restriction among the given predicates.
	 * @param node The restriction.
	 * @param predicates The IRIs of the cardinality predicates.
	 * @returns The count, or `undefined` where it states none.
	 */
	private _getCount(node: Quad_Subject, predicates: readonly string[]): number | undefined {
		return predicates
			.flatMap(predicate => this._getObjects(node, predicate))
			.flatMap(term => term.termType === 'Literal' ? [Number(term.value)] : [])
			.find(count => Number.isInteger(count) && count >= 0);
	}

	/**
	 * Get the values of a predicate of a subject.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate.
	 * @returns The values.
	 */
	private _getObjects(subject: Quad_Subject, predicate: string): Quad_Object[] {
		return Array.from(this._store.matchAll(undefined, subject, RdfDataFactory.namedNode(predicate), null), quad => quad.object);
	}
}
