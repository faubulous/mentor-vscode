import { OWL, RDF, RDFS, Store } from '@faubulous/mentor-rdf';
import { getClassWithSuperClasses, isInstanceOf } from '@src/utilities/store-statements';
import { ClassExpressionKind, PredicateRangeData } from './predicate-range';
import { PropertySchemaService } from './property-schema-service';
import { ValueExpectation } from './value-expectation';

/**
 * What a range says about the values of a predicate, before it is known where it was read from.
 */
type ValueRange = Omit<PredicateRangeData, 'source'>;

/**
 * The properties of RDF, RDFS and OWL whose values are resources, which a new value starts as a
 * resource for where nothing else tells.
 */
const KNOWN_OBJECT_PROPERTIES: ReadonlySet<string> = new Set([
	RDF.type,
	RDFS.subClassOf,
	RDFS.domain,
	RDFS.range,
	RDFS.isDefinedBy,
	RDFS.seeAlso,
	OWL.equivalentClass,
	OWL.intersectionOf,
	OWL.unionOf,
	OWL.complementOf,
	OWL.onProperty,
	OWL.someValuesFrom,
	OWL.allValuesFrom
]);

/**
 * Tells what values a predicate takes for a resource, from all graphs of the store: first what the
 * schema of the types of the resource says, its SHACL property shapes and OWL restrictions, then
 * the ranges of the predicate; literals or resources where these agree, of the datatype where they
 * name exactly one. Where nothing tells, an object property takes resources and a datatype property
 * literals. Memoized until the store changes.
 */
export class PredicateRangeResolver {
	/**
	 * The version of the store the ranges were read at.
	 */
	private _version = -1;

	/**
	 * The range of each predicate and set of types asked for, `undefined` where the store tells none.
	 */
	private readonly _ranges = new Map<string, PredicateRangeData | undefined>();

	/**
	 * Create a resolver.
	 * @param _store The store.
	 * @param _schema The schema of the resources of the store.
	 */
	constructor(private readonly _store: Store, private readonly _schema: PropertySchemaService) { }

	/**
	 * What values a predicate takes for a resource of the given types.
	 * @param predicate The IRI of the predicate.
	 * @param typeIris The types of the resource, asserted and inferred, whose schema is read.
	 * @returns The range, or `undefined` where the store tells nothing.
	 */
	resolve(predicate: string, typeIris: readonly string[]): PredicateRangeData | undefined {
		if (this._version !== this._store.version) {
			this._version = this._store.version;
			this._ranges.clear();
		}

		const key = [predicate, ...[...typeIris].sort()].join('\n');

		if (!this._ranges.has(key)) {
			this._ranges.set(key, this._read(predicate, typeIris));
		}

		return this._ranges.get(key);
	}

	/**
	 * Get the classes the values of a predicate are instances of for a resource of the given types:
	 * those its schema names, else the classes among its ranges.
	 * @param predicate The IRI of the predicate.
	 * @param typeIris The types of the resource, asserted and inferred, whose schema is read.
	 * @returns The IRIs of the classes; none where no shape, restriction or range names one.
	 */
	getRangeClasses(predicate: string, typeIris: readonly string[]): string[] {
		const classes = this._schema.getValueExpectation(predicate, typeIris).classes;

		return [...(classes.length > 0 ? classes : this._schema.getRangeExpectation(predicate).classes)];
	}

	/**
	 * Read what values a predicate takes, by the order of the sources.
	 * @param predicate The IRI of the predicate.
	 * @param typeIris The types of the resource.
	 * @returns The range, or `undefined`.
	 */
	private _read(predicate: string, typeIris: readonly string[]): PredicateRangeData | undefined {
		const classExpression = this._classExpressionOf(predicate, typeIris);
		const range = _toRange(this._schema.getValueExpectation(predicate, typeIris)) ?? _toRange(this._schema.getRangeExpectation(predicate));

		if (range) {
			return classExpression ? { ...range, source: 'range', classExpression } : { ...range, source: 'range' };
		}

		if (classExpression) {
			return { type: 'resource', source: 'range', classExpression };
		}

		const fallback = this._fromPropertyType(predicate);

		return fallback ? { ...fallback, source: 'propertyType' } : undefined;
	}

	/**
	 * Tell whether a predicate takes class expressions or data ranges: where all its ranges are
	 * classes of classes, such as `rdfs:Class` and `owl:Class`, it takes class expressions, and where
	 * they are classes of datatypes, data ranges; the range of a datatype property is a data range.
	 * The types of resources are no class expressions here, as a card shows them apart.
	 * @param predicate The IRI of the predicate.
	 * @param typeIris The types of the resource.
	 * @returns The kind of expression, or `undefined` where it takes none.
	 */
	private _classExpressionOf(predicate: string, typeIris: readonly string[]): ClassExpressionKind | undefined {
		if (predicate === RDF.type) {
			return undefined;
		}

		if (predicate === RDFS.range && typeIris.includes(OWL.DatatypeProperty)) {
			return 'dataRange';
		}

		const kinds = new Set(this._schema.getRanges(predicate).map(range => this._expressionKindOfRange(range)));
		const [kind] = kinds;

		return kinds.size === 1 ? kind : undefined;
	}

	/**
	 * Tell what kind of expression a range of a predicate is a class of: `rdfs:Datatype` and its
	 * subclasses of data ranges, other subclasses of `rdfs:Class` of class expressions.
	 * @param range The IRI of the range.
	 * @returns The kind, or `undefined` where the range is no class of classes.
	 */
	private _expressionKindOfRange(range: string): ClassExpressionKind | undefined {
		const classes = getClassWithSuperClasses(this._store, range);

		if (classes.has(RDFS.Datatype)) {
			return 'dataRange';
		}

		return classes.has(RDFS.Class) ? 'class' : undefined;
	}

	/**
	 * What the type of a property says about its values, where no range tells: an object property,
	 * or a property of RDF, RDFS or OWL known to take resources, takes resources, and a datatype
	 * property literals.
	 * @param predicate The IRI of the predicate.
	 * @returns The range, or `undefined`.
	 */
	private _fromPropertyType(predicate: string): ValueRange | undefined {
		if (KNOWN_OBJECT_PROPERTIES.has(predicate) || isInstanceOf(this._store, predicate, [OWL.ObjectProperty])) {
			return { type: 'resource' };
		}

		return isInstanceOf(this._store, predicate, [OWL.DatatypeProperty]) ? { type: 'literal' } : undefined;
	}
}

/**
 * What an expectation of values says as a range: literals or resources where it tells the kind,
 * of the datatype where it names exactly one.
 * @param values The expectation.
 * @returns The range, or `undefined` where the kind is open.
 */
function _toRange(values: ValueExpectation): ValueRange | undefined {
	if (values.kind === 'literal' && values.datatypes.length === 1) {
		return { type: 'literal', datatype: values.datatypes[0] };
	}

	return values.kind ? { type: values.kind } : undefined;
}
