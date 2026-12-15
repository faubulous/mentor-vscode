import { OWL, RDF, RDFS, Store, XSD } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getSchemaOrgIris, getSchemaOrgLocalName, SchemaOrg } from '@src/utilities/schema-org';
import { getClassWithSuperClasses, getObjectIris, isDatatype, isInstanceOf } from '@src/utilities/store-statements';
import { ClassRestrictionService } from './class-restriction-service';
import { PropertyExpectation, PropertyExpectationSource } from './property-expectation';
import { PropertySchema } from './property-schema';
import { PropertyShapeIndex } from './property-shape-index';
import { EMPTY_VALUE_EXPECTATION, isEmptyValueExpectation, mergeValueExpectations, ValueExpectation } from './value-expectation';

/**
 * The domains every resource is in, which tell nothing about the resources a predicate is for.
 */
const GENERAL_DOMAINS: ReadonlySet<string> = new Set([RDFS.Resource, OWL.Thing]);

/**
 * The ranges that take literals of any datatype or language.
 */
const PLAIN_LITERAL_RANGES: ReadonlySet<string> = new Set([RDFS.Literal, RDF.langString]);

/**
 * The XSD datatype each schema.org data type is written as; `undefined` for text of any datatype.
 */
const SCHEMA_ORG_DATATYPES: ReadonlyMap<string, string | undefined> = new Map([
	[SchemaOrg.Text, undefined],
	[SchemaOrg.Boolean, XSD.boolean],
	[SchemaOrg.Date, XSD.date],
	[SchemaOrg.DateTime, XSD.dateTime],
	[SchemaOrg.Time, XSD.time],
	[SchemaOrg.Number, XSD.decimal],
	[SchemaOrg.Integer, XSD.integer],
	[SchemaOrg.Float, XSD.double]
]);

/**
 * What the sources of a schema say about one predicate, before they are joined.
 */
interface PropertyFindings {
	/**
	 * Where the predicate was read from.
	 */
	readonly sources: Set<PropertyExpectationSource>;

	/**
	 * The least numbers of values the sources tell.
	 */
	readonly minCounts: number[];

	/**
	 * The greatest numbers of values the sources tell.
	 */
	readonly maxCounts: number[];

	/**
	 * What the property shapes say about the values.
	 */
	readonly shapeValues: ValueExpectation[];

	/**
	 * What the restrictions say about the values.
	 */
	readonly restrictionValues: ValueExpectation[];

	/**
	 * The first `sh:order` read.
	 */
	order?: number;

	/**
	 * The first `sh:group` read.
	 */
	group?: string;

	/**
	 * The first `sh:name` read.
	 */
	name?: string;
}

/**
 * Tells what the schema in the store expects of resources: which predicates the resources of given
 * types have, how often, and what values they take. It reads the SHACL property shapes and the OWL
 * restrictions of the types and their superclasses, and the predicates whose `rdfs:domain` or
 * `schema:domainIncludes` is one of them; values the shapes and restrictions say nothing about are
 * told by the `rdfs:range` of the predicate, else its `schema:rangeIncludes`. Memoized until the
 * store changes.
 */
export class PropertySchemaService {
	/**
	 * The version of the store the schemas were read at.
	 */
	private _version = -1;

	/**
	 * The schema of each set of types asked for.
	 */
	private readonly _schemas = new Map<string, PropertySchema>();

	/**
	 * What the ranges of each predicate asked for say about its values.
	 */
	private readonly _ranges = new Map<string, ValueExpectation>();

	/**
	 * Create a service.
	 * @param _store The store.
	 * @param _shapes The property shapes of types.
	 * @param _restrictions The OWL restrictions of classes.
	 */
	constructor(
		private readonly _store: Store,
		private readonly _shapes = new PropertyShapeIndex(_store),
		private readonly _restrictions = new ClassRestrictionService(_store)
	) { }

	/**
	 * Get what the schema expects of a resource of the given types.
	 * @param typeIris The types of the resource.
	 * @returns The schema; an empty one where the resource has no type.
	 */
	getSchema(typeIris: readonly string[]): PropertySchema {
		this._clearIfChanged();

		if (typeIris.length === 0) {
			return PropertySchema.EMPTY;
		}

		const key = [...typeIris].sort().join('\n');
		let schema = this._schemas.get(key);

		if (!schema) {
			schema = this._readSchema(typeIris);
			this._schemas.set(key, schema);
		}

		return schema;
	}

	/**
	 * Get what the values of a predicate are expected to be on a resource of the given types: what
	 * its schema says, else what the ranges of the predicate say.
	 * @param predicate The IRI of the predicate.
	 * @param typeIris The types of the resource.
	 * @returns The expectation; an empty one where nothing tells.
	 */
	getValueExpectation(predicate: string, typeIris: readonly string[]): ValueExpectation {
		return this.getSchema(typeIris).getExpectation(predicate)?.values ?? this.getRangeExpectation(predicate);
	}

	/**
	 * Get what the ranges of a predicate say about its values, of whatever resource: a datatype gives
	 * literals of it, a class resources of it, and ranges that mix both leave the kind open.
	 * @param predicate The IRI of the predicate.
	 * @returns The expectation; an empty one where the predicate has no range.
	 */
	getRangeExpectation(predicate: string): ValueExpectation {
		this._clearIfChanged();

		let values = this._ranges.get(predicate);

		if (!values) {
			const ranges = this.getRanges(predicate).map(iri => this._readRange(iri));

			values = ranges.length > 0 ? mergeValueExpectations(ranges) : EMPTY_VALUE_EXPECTATION;
			this._ranges.set(predicate, values);
		}

		return values;
	}

	/**
	 * Get the classes that have a node shape, whose resources a form expects predicates of.
	 * @returns The IRIs of the classes.
	 */
	getShapedClasses(): ReadonlySet<string> {
		return this._shapes.getShapedClasses();
	}

	/**
	 * Get the ranges of a predicate: its `rdfs:range`, else its `schema:rangeIncludes`.
	 * @param predicate The IRI of the predicate.
	 * @returns The IRIs of the ranges.
	 */
	getRanges(predicate: string): string[] {
		const subject = RdfDataFactory.namedNode(predicate);
		const ranges = getObjectIris(this._store, subject, [RDFS.range]);

		return ranges.length > 0 ? ranges : getObjectIris(this._store, subject, getSchemaOrgIris(SchemaOrg.rangeIncludes));
	}

	/**
	 * Forget what was read once the store changed.
	 */
	private _clearIfChanged(): void {
		if (this._version !== this._store.version) {
			this._version = this._store.version;
			this._schemas.clear();
			this._ranges.clear();
		}
	}

	/**
	 * Read the schema of a resource of the given types from its shapes, restrictions and domains.
	 * @param typeIris The types of the resource.
	 * @returns The schema.
	 */
	private _readSchema(typeIris: readonly string[]): PropertySchema {
		const types = Array.from(new Set(typeIris.flatMap(type => Array.from(getClassWithSuperClasses(this._store, type)))));
		const findings = new Map<string, PropertyFindings>();

		for (const shape of this._shapes.getShapes(types)) {
			const found = _getOrCreate(findings, shape.path);

			found.sources.add('shape');
			found.shapeValues.push(shape.values);
			_addCounts(found, shape.minCount, shape.maxCount);
			found.order ??= shape.order;
			found.group ??= shape.group;
			found.name ??= shape.name;
		}

		for (const restriction of types.flatMap(type => this._restrictions.getRestrictions(type))) {
			const found = _getOrCreate(findings, restriction.property);

			found.sources.add('restriction');
			found.restrictionValues.push(restriction.values);
			_addCounts(found, restriction.minCount, restriction.maxCount);
		}

		for (const predicate of types.flatMap(type => this._getDomainPredicates(type))) {
			_getOrCreate(findings, predicate).sources.add('domain');
		}

		const expectations = Array.from(findings, ([predicate, found]) => this._createExpectation(predicate, found));
		const ordered = expectations.map((expectation, index) => ({ expectation, index }));

		ordered.sort((a, b) => (a.expectation.order ?? Infinity) - (b.expectation.order ?? Infinity) || a.index - b.index);

		return new PropertySchema(types, ordered.map(item => item.expectation));
	}

	/**
	 * Create the expectation of a predicate from what its sources say: the values of its shapes,
	 * else of its restrictions, else of its ranges; the highest least count and the lowest greatest.
	 * @param predicate The IRI of the predicate.
	 * @param found What the sources say.
	 * @returns The expectation.
	 */
	private _createExpectation(predicate: string, found: PropertyFindings): PropertyExpectation {
		const shapeValues = mergeValueExpectations(found.shapeValues);
		const restrictionValues = mergeValueExpectations(found.restrictionValues);
		let values = this.getRangeExpectation(predicate);

		if (!isEmptyValueExpectation(shapeValues)) {
			values = shapeValues;
		} else if (!isEmptyValueExpectation(restrictionValues)) {
			values = restrictionValues;
		}

		return {
			predicate,
			sources: Array.from(found.sources),
			minCount: found.minCounts.length > 0 ? Math.max(...found.minCounts) : undefined,
			maxCount: found.maxCounts.length > 0 ? Math.min(...found.maxCounts) : undefined,
			order: found.order,
			group: found.group,
			name: found.name,
			values
		};
	}

	/**
	 * Get the predicates whose `rdfs:domain` or `schema:domainIncludes` is a class; none for the
	 * classes every resource is in.
	 * @param type The IRI of the class.
	 * @returns The IRIs of the predicates.
	 */
	private _getDomainPredicates(type: string): string[] {
		if (GENERAL_DOMAINS.has(type)) {
			return [];
		}

		const typeNode = RdfDataFactory.namedNode(type);
		const predicates: string[] = [];

		for (const domain of [RDFS.domain, ...getSchemaOrgIris(SchemaOrg.domainIncludes)]) {
			for (const quad of this._store.matchAll(undefined, null, RdfDataFactory.namedNode(domain), typeNode)) {
				if (quad.subject.termType === 'NamedNode') {
					predicates.push(quad.subject.value);
				}
			}
		}

		return predicates;
	}

	/**
	 * Read what a range says about the values: literals for a datatype, of that datatype where it is
	 * one; resources of the class otherwise.
	 * @param iri The IRI of the range.
	 * @returns The expectation.
	 */
	private _readRange(iri: string): ValueExpectation {
		const literals = { ...EMPTY_VALUE_EXPECTATION, kind: 'literal' as const };

		if (PLAIN_LITERAL_RANGES.has(iri)) {
			return literals;
		}

		if (isDatatype(this._store, iri)) {
			return { ...literals, datatypes: [iri] };
		}

		const schemaOrgName = getSchemaOrgLocalName(iri);

		if (schemaOrgName !== undefined && SCHEMA_ORG_DATATYPES.has(schemaOrgName)) {
			const datatype = SCHEMA_ORG_DATATYPES.get(schemaOrgName);

			return datatype ? { ...literals, datatypes: [datatype] } : literals;
		}

		if (isInstanceOf(this._store, iri, getSchemaOrgIris(SchemaOrg.DataType))) {
			return literals;
		}

		return { ...EMPTY_VALUE_EXPECTATION, kind: 'resource', classes: [iri] };
	}
}

/**
 * Get the findings of a predicate, created where there are none yet.
 * @param findings The findings of each predicate; added to.
 * @param predicate The IRI of the predicate.
 * @returns The findings.
 */
function _getOrCreate(findings: Map<string, PropertyFindings>, predicate: string): PropertyFindings {
	let found = findings.get(predicate);

	if (!found) {
		found = { sources: new Set(), minCounts: [], maxCounts: [], shapeValues: [], restrictionValues: [] };
		findings.set(predicate, found);
	}

	return found;
}

/**
 * Add the counts a source tells of a predicate.
 * @param found The findings of the predicate; added to.
 * @param minCount The least number of values, if told.
 * @param maxCount The greatest number of values, if told.
 */
function _addCounts(found: PropertyFindings, minCount: number | undefined, maxCount: number | undefined): void {
	if (minCount !== undefined) {
		found.minCounts.push(minCount);
	}

	if (maxCount !== undefined) {
		found.maxCounts.push(maxCount);
	}
}
