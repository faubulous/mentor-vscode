import { OWL, RDF, RDFS, Store } from '@faubulous/mentor-rdf';
import { Quad_Subject } from '@rdfjs/types';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getSchemaOrgIris, SchemaOrg } from '@src/utilities/schema-org';
import { getClassWithSuperClasses, getObjectIris } from '@src/utilities/store-statements';
import { DocumentUsageService } from './document-usage-service';
import { DocumentUsageStatistics } from './document-usage-statistics';
import { PropertyExpectation } from './property-expectation';
import { PropertySchemaService } from './property-schema-service';
import { TermRelevance, TermRelevanceData, TermSearchStatement, TermSearchTargetType } from './term-search';

/**
 * The domains every resource is in, which tell nothing about the resources a predicate is for.
 */
const GENERAL_DOMAINS: ReadonlySet<string> = new Set([RDFS.Resource, OWL.Thing]);

/**
 * Tells how relevant a candidate term of a search is, by its IRI.
 */
export type TermRelevanceLookup = (iri: string) => TermRelevanceData;

/**
 * Tells how relevant terms are to the statement they are picked for, so the pickers of the form
 * editor and the completion of the text editor offer the relevant ones first, and only those where
 * any of them matches. It joins what the schema expects of the resource of the statement with how
 * the document uses its terms:
 * - a predicate is required or expected where the schema of the types of the resource names it,
 *   and used where other resources of the same type in the document have it;
 * - a value is expected where it is a member of `sh:in` or an instance of a class the schema
 *   expects, and used where the document has it as a value of the same predicate;
 * - a class for the type of a resource is expected where it has a node shape, and used where the
 *   document types resources with it;
 * - a datatype is expected where the schema names it for the predicate, and used where the
 *   document writes literals of the predicate with it.
 * What it reads from the store is memoized until the store changes.
 */
export class TermRelevanceService {
	/**
	 * The version of the store the domains and types were read at.
	 */
	private _version = -1;

	/**
	 * The domains of each predicate, `schema:domainIncludes` included, without the general ones.
	 */
	private readonly _domains = new Map<string, readonly string[]>();

	/**
	 * The types of each resource, with their superclasses.
	 */
	private readonly _types = new Map<string, ReadonlySet<string>>();

	/**
	 * Create a service.
	 * @param _store The store.
	 * @param _schema The schema of the resources of the store.
	 * @param _usage How the documents use their terms.
	 */
	constructor(private readonly _store: Store, private readonly _schema: PropertySchemaService, private readonly _usage: DocumentUsageService) { }

	/**
	 * Create the lookup of how relevant the terms of a search are to the statement they are picked
	 * for, which reads the schema and the usage of the document once for all candidates.
	 * @param targetType The type of terms searched.
	 * @param statement The statement the terms are picked for.
	 * @param context The document the terms are picked for.
	 * @param subjectTypes The types of the resource of the statement, asserted and inferred.
	 * @returns The lookup, or `undefined` where the statement tells nothing about terms of the type,
	 * as for a value without a predicate.
	 */
	createLookup(targetType: TermSearchTargetType, statement: TermSearchStatement, context: IDocumentContext, subjectTypes: readonly string[]): TermRelevanceLookup | undefined {
		this._clearIfChanged();

		const usage = this._usage.getStatistics(context);

		switch (targetType) {
			case 'predicate':
				return this._createPredicateLookup(statement.subject, subjectTypes, usage, context);
			case 'class':
				return this._createClassLookup(statement.predicate, subjectTypes, usage);
			case 'resource':
				return statement.predicate ? this._createValueLookup(statement.predicate, subjectTypes, usage) : undefined;
			case 'datatype':
				return statement.predicate ? this._createDatatypeLookup(statement.predicate, subjectTypes, usage) : undefined;
		}
	}

	/**
	 * Create the lookup of predicates for a resource: required, expected, or at their maximum, by the
	 * schema of its types; used by the resources of the same types; else general, or other where
	 * their domain is another class.
	 * @param subject The resource, whose values tell whether a predicate is required or at its maximum.
	 * @param types The types of the resource.
	 * @param usage How the document uses its terms.
	 * @param context The document, whose statements of the resource are counted.
	 * @returns The lookup.
	 */
	private _createPredicateLookup(subject: Quad_Subject | undefined, types: readonly string[], usage: DocumentUsageStatistics, context: IDocumentContext): TermRelevanceLookup {
		const schema = this._schema.getSchema(types);

		return iri => {
			const usageCount = _getMaximum(types.map(type => usage.getPredicateCount(type, iri)));
			const expectation = schema.getExpectation(iri);

			if (expectation) {
				return this._getExpectedPredicateRelevance(expectation, subject ? this._countValues(subject, iri, context) : 0, usageCount);
			}

			if (usageCount !== undefined) {
				return { relevance: 'used', usageCount };
			}

			return { relevance: types.length > 0 && this._getDomains(iri).length > 0 ? 'other' : 'general' };
		};
	}

	/**
	 * Tell how relevant a predicate the schema expects is: required where the resource must have it
	 * and has none, else expected; general where the resource has as many values as allowed.
	 * @param expectation What the schema expects of the predicate.
	 * @param valueCount How many values the resource has.
	 * @param usageCount How many resources of the same types use the predicate.
	 * @returns The relevance and its marks.
	 */
	private _getExpectedPredicateRelevance(expectation: PropertyExpectation, valueCount: number, usageCount: number | undefined): TermRelevanceData {
		const { minCount, maxCount, order } = expectation;
		const atMaximum = maxCount !== undefined && valueCount >= maxCount;
		let relevance: TermRelevance = 'expected';

		if (atMaximum) {
			relevance = 'general';
		} else if ((minCount ?? 0) > 0 && valueCount === 0) {
			relevance = 'required';
		}

		return {
			relevance,
			usageCount,
			cardinality: minCount !== undefined || maxCount !== undefined ? { min: minCount, max: maxCount } : undefined,
			atMaximum: atMaximum || undefined,
			order
		};
	}

	/**
	 * Create the lookup of classes: for the type of a resource, expected where the schema names them
	 * for `rdf:type` or they have a node shape, used where the document types resources with them;
	 * for a value of another predicate, expected where they are members of its `sh:in`, used where
	 * the document has them as its values.
	 * @param predicate The IRI of the predicate; `rdf:type` or none for the type of a resource.
	 * @param types The types of the resource.
	 * @param usage How the document uses its terms.
	 * @returns The lookup.
	 */
	private _createClassLookup(predicate: string | undefined, types: readonly string[], usage: DocumentUsageStatistics): TermRelevanceLookup {
		const typed = predicate === undefined || predicate === RDF.type;
		const values = this._schema.getValueExpectation(predicate ?? RDF.type, types);
		const expected = new Set(values.members.map(member => member.value));
		const counts = typed ? usage.getTypeCounts() : usage.getValueCounts(predicate);
		const shaped = typed ? this._schema.getShapedClasses() : new Set<string>();

		return iri => _getCountedRelevance(expected.has(iri) || shaped.has(iri), counts.get(iri));
	}

	/**
	 * Create the lookup of resources as values of a predicate: expected where they are members of
	 * its `sh:in` or instances of a class the schema expects, used where the document has them as
	 * its values; other where the expected classes are known and they are of none, else general.
	 * @param predicate The IRI of the predicate.
	 * @param types The types of the resource.
	 * @param usage How the document uses its terms.
	 * @returns The lookup.
	 */
	private _createValueLookup(predicate: string, types: readonly string[], usage: DocumentUsageStatistics): TermRelevanceLookup {
		const values = this._schema.getValueExpectation(predicate, types);
		const classes = values.classes.length > 0 ? values.classes : this._schema.getRangeExpectation(predicate).classes;
		const members = new Set(values.members.map(member => member.value));
		const counts = usage.getValueCounts(predicate);

		return iri => {
			const usageCount = counts.get(iri);
			const valueTypes = classes.length > 0 ? this._getTypes(iri) : undefined;

			if (members.has(iri) || (valueTypes && classes.some(type => valueTypes.has(type)))) {
				return { relevance: 'expected', usageCount };
			}

			if (usageCount !== undefined) {
				return { relevance: 'used', usageCount };
			}

			return { relevance: valueTypes && valueTypes.size > 0 ? 'other' : 'general' };
		};
	}

	/**
	 * Create the lookup of datatypes of the literals of a predicate: expected where the schema names
	 * them, used where the document writes literals of the predicate with them.
	 * @param predicate The IRI of the predicate.
	 * @param types The types of the resource.
	 * @param usage How the document uses its terms.
	 * @returns The lookup.
	 */
	private _createDatatypeLookup(predicate: string, types: readonly string[], usage: DocumentUsageStatistics): TermRelevanceLookup {
		const expected = new Set(this._schema.getValueExpectation(predicate, types).datatypes);
		const counts = usage.getDatatypeCounts(predicate);

		return iri => _getCountedRelevance(expected.has(iri), counts.get(iri));
	}

	/**
	 * Count the values a resource has of a predicate in the statements of a document.
	 * @param subject The resource.
	 * @param predicate The IRI of the predicate.
	 * @param context The document.
	 * @returns The number of values.
	 */
	private _countValues(subject: Quad_Subject, predicate: string, context: IDocumentContext): number {
		let count = 0;

		for (const _quad of this._store.matchAll(context.graphs, subject, RdfDataFactory.namedNode(predicate), null, false)) {
			count++;
		}

		return count;
	}

	/**
	 * Forget what was read once the store changed.
	 */
	private _clearIfChanged(): void {
		if (this._version !== this._store.version) {
			this._version = this._store.version;
			this._domains.clear();
			this._types.clear();
		}
	}

	/**
	 * Get the domains of a predicate that tell which resources it is for: its `rdfs:domain` and its
	 * `schema:domainIncludes`, without those every resource is in.
	 * @param predicate The IRI of the predicate.
	 * @returns The IRIs of the domains.
	 */
	private _getDomains(predicate: string): readonly string[] {
		let domains = this._domains.get(predicate);

		if (!domains) {
			domains = getObjectIris(this._store, RdfDataFactory.namedNode(predicate), [RDFS.domain, ...getSchemaOrgIris(SchemaOrg.domainIncludes)]).filter(domain => !GENERAL_DOMAINS.has(domain));
			this._domains.set(predicate, domains);
		}

		return domains;
	}

	/**
	 * Get the types of a resource with their superclasses, from all graphs of the store.
	 * @param iri The IRI of the resource.
	 * @returns The IRIs of the classes.
	 */
	private _getTypes(iri: string): ReadonlySet<string> {
		let types = this._types.get(iri);

		if (!types) {
			types = new Set(getObjectIris(this._store, RdfDataFactory.namedNode(iri), [RDF.type]).flatMap(type => Array.from(getClassWithSuperClasses(this._store, type))));
			this._types.set(iri, types);
		}

		return types;
	}
}

/**
 * Tell how relevant a term is that the schema expects or the document uses.
 * @param expected Whether the schema expects it.
 * @param usageCount How often the document uses it in the same place.
 * @returns Expected, else used where the document uses it, else general.
 */
function _getCountedRelevance(expected: boolean, usageCount: number | undefined): TermRelevanceData {
	if (expected) {
		return { relevance: 'expected', usageCount };
	}

	return usageCount !== undefined ? { relevance: 'used', usageCount } : { relevance: 'general' };
}

/**
 * The greatest of counts, where any is above zero.
 * @param counts The counts.
 * @returns The greatest count, or `undefined` where none is above zero.
 */
function _getMaximum(counts: readonly number[]): number | undefined {
	const maximum = Math.max(0, ...counts);

	return maximum > 0 ? maximum : undefined;
}
