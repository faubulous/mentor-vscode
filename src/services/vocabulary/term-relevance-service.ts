import { OWL, RDF, RDFS, Store } from '@faubulous/mentor-rdf';
import { Quad_Object, Quad_Subject } from '@rdfjs/types';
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
 * The classes every resource is in, which tell nothing about the resources a predicate is for, nor
 * which resources are written alike.
 */
const GENERAL_CLASSES: ReadonlySet<string> = new Set([RDFS.Resource, OWL.Thing]);

/**
 * Tells how relevant a candidate term of a search is, by its IRI.
 */
export type TermRelevanceLookup = (iri: string) => TermRelevanceData;

/**
 * Tells how often the document uses a term in a place, by its IRI; `undefined` where it does not.
 */
type UsageCountLookup = (iri: string) => number | undefined;

/**
 * Tells how relevant terms are to the statement they are picked for, so the pickers of the form
 * editor and the completion of the text editor offer the relevant ones first, and only those where
 * any of them matches. It joins what the schema expects of the resource of the statement with how
 * the document uses its terms:
 * - a predicate is required or expected where the schema of the types of the resource names it,
 *   and used where other resources of the document have it whose types are those types or their
 *   subclasses, as an `owl:Class` is an `rdfs:Class`;
 * - a value is expected where it is a member of `sh:in` or an instance of a class the schema
 *   expects, and used where the document has it as a value of the same predicate;
 * - a class for the type of a resource is expected where it has a node shape, and used where the
 *   document types resources with it;
 * - a datatype is expected where the schema names it for the predicate, and used where the
 *   document writes literals of the predicate with it.
 * The statements of the resource itself are not counted as usage, so a term does not become used
 * by the resource that is being edited.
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
	 * Each class with its superclasses.
	 */
	private readonly _superClasses = new Map<string, ReadonlySet<string>>();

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
				return this._createClassLookup(statement, subjectTypes, usage, context);
			case 'resource':
				return statement.predicate ? this._createValueLookup({ ...statement, predicate: statement.predicate }, subjectTypes, usage, context) : undefined;
			case 'datatype':
				return statement.predicate ? this._createDatatypeLookup({ ...statement, predicate: statement.predicate }, subjectTypes, usage, context) : undefined;
		}
	}

	/**
	 * Get the share of the other resources of a document, of the types of a resource or their
	 * subclasses, that have each predicate.
	 * @param subject The resource, whose own statements are not counted.
	 * @param subjectTypes The types of the resource.
	 * @param context The document.
	 * @returns The share of the resources, above zero and up to one, by the IRI of the predicate;
	 * empty where the document has no other resource of the types.
	 */
	getPredicateShares(subject: Quad_Subject, subjectTypes: readonly string[], context: IDocumentContext): ReadonlyMap<string, number> {
		this._clearIfChanged();

		const usage = this._usage.getStatistics(context);
		const types = this._getDocumentSubclasses(subjectTypes, usage);
		const subjectCount = usage.getSubjectCount(types, subject);
		const shares = new Map<string, number>();

		if (subjectCount === 0) {
			return shares;
		}

		for (const [predicate, count] of usage.getPredicateCounts(types, subject)) {
			shares.set(predicate, count / subjectCount);
		}

		return shares;
	}

	/**
	 * Create the lookup of predicates for a resource: required, expected, or at their maximum, by the
	 * schema of its types; used by the other resources of the document of the same types or their
	 * subclasses; else general, or other where their domain is another class.
	 * @param subject The resource, whose values tell whether a predicate is required or at its maximum.
	 * @param types The types of the resource.
	 * @param usage How the document uses its terms.
	 * @param context The document, whose statements of the resource are counted.
	 * @returns The lookup.
	 */
	private _createPredicateLookup(subject: Quad_Subject | undefined, types: readonly string[], usage: DocumentUsageStatistics, context: IDocumentContext): TermRelevanceLookup {
		const schema = this._schema.getSchema(types);
		const counts = usage.getPredicateCounts(this._getDocumentSubclasses(types, usage), subject);

		return iri => {
			const usageCount = counts.get(iri);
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
	 * @param statement The statement: its predicate is `rdf:type` or none for the type of a resource.
	 * @param types The types of the resource.
	 * @param usage How the document uses its terms.
	 * @param context The document, whose statements of the resource are not counted.
	 * @returns The lookup.
	 */
	private _createClassLookup(statement: TermSearchStatement, types: readonly string[], usage: DocumentUsageStatistics, context: IDocumentContext): TermRelevanceLookup {
		const predicate = statement.predicate ?? RDF.type;
		const typed = predicate === RDF.type;
		const values = this._schema.getValueExpectation(predicate, types);
		const expected = new Set(values.members.map(member => member.value));
		const counts = this._countWithoutSubject(typed ? usage.getTypeCounts() : usage.getValueCounts(predicate), statement.subject, predicate, context, _getIri);
		const shaped = typed ? this._schema.getShapedClasses() : new Set<string>();

		return iri => _getCountedRelevance(expected.has(iri) || shaped.has(iri), counts(iri));
	}

	/**
	 * Create the lookup of resources as values of a predicate: expected where they are members of
	 * its `sh:in` or instances of a class the schema expects, used where the document has them as
	 * its values; other where the expected classes are known and they are of none, else general.
	 * @param statement The statement, with the IRI of its predicate.
	 * @param types The types of the resource.
	 * @param usage How the document uses its terms.
	 * @param context The document, whose statements of the resource are not counted.
	 * @returns The lookup.
	 */
	private _createValueLookup(statement: TermSearchStatement & { predicate: string }, types: readonly string[], usage: DocumentUsageStatistics, context: IDocumentContext): TermRelevanceLookup {
		const { subject, predicate } = statement;
		const values = this._schema.getValueExpectation(predicate, types);
		const classes = values.classes.length > 0 ? values.classes : this._schema.getRangeExpectation(predicate).classes;
		const members = new Set(values.members.map(member => member.value));
		const counts = this._countWithoutSubject(usage.getValueCounts(predicate), subject, predicate, context, _getIri);

		return iri => {
			const usageCount = counts(iri);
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
	 * @param statement The statement, with the IRI of its predicate.
	 * @param types The types of the resource.
	 * @param usage How the document uses its terms.
	 * @param context The document, whose statements of the resource are not counted.
	 * @returns The lookup.
	 */
	private _createDatatypeLookup(statement: TermSearchStatement & { predicate: string }, types: readonly string[], usage: DocumentUsageStatistics, context: IDocumentContext): TermRelevanceLookup {
		const { subject, predicate } = statement;
		const expected = new Set(this._schema.getValueExpectation(predicate, types).datatypes);
		const counts = this._countWithoutSubject(usage.getDatatypeCounts(predicate), subject, predicate, context, _getDatatype);

		return iri => _getCountedRelevance(expected.has(iri), counts(iri));
	}

	/**
	 * Tell how often the other resources of a document use terms as values of a predicate: the
	 * counts of the document, less those of the statements of the resource itself.
	 * @param counts How often the document uses each term, by its IRI.
	 * @param subject The resource, if the statement names one.
	 * @param predicate The IRI of the predicate.
	 * @param context The document.
	 * @param keyOf The IRI a value is counted by, such as the datatype of a literal; `undefined` for a
	 * value that is not counted.
	 * @returns The lookup of the counts.
	 */
	private _countWithoutSubject(counts: ReadonlyMap<string, number>, subject: Quad_Subject | undefined, predicate: string, context: IDocumentContext, keyOf: (value: Quad_Object) => string | undefined): UsageCountLookup {
		const own = new Map<string, number>();

		if (subject) {
			for (const quad of this._store.matchAll(context.graphs, subject, RdfDataFactory.namedNode(predicate), null, false)) {
				const key = keyOf(quad.object);

				if (key !== undefined) {
					own.set(key, (own.get(key) ?? 0) + 1);
				}
			}
		}

		return iri => {
			const count = (counts.get(iri) ?? 0) - (own.get(iri) ?? 0);

			return count > 0 ? count : undefined;
		};
	}

	/**
	 * Get the types of the document that are the given types or their subclasses, leaving out the
	 * classes every resource is in.
	 * @param types The IRIs of the types.
	 * @param usage How the document uses its terms.
	 * @returns The IRIs of the types of the document.
	 */
	private _getDocumentSubclasses(types: readonly string[], usage: DocumentUsageStatistics): string[] {
		const specific = new Set(types.filter(type => !GENERAL_CLASSES.has(type)));

		if (specific.size === 0) {
			return [];
		}

		return Array.from(usage.getTypeCounts().keys()).filter(type => Array.from(this._getSuperClasses(type)).some(superClass => specific.has(superClass)));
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
			this._superClasses.clear();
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
			domains = getObjectIris(this._store, RdfDataFactory.namedNode(predicate), [RDFS.domain, ...getSchemaOrgIris(SchemaOrg.domainIncludes)]).filter(domain => !GENERAL_CLASSES.has(domain));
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
			types = new Set(getObjectIris(this._store, RdfDataFactory.namedNode(iri), [RDF.type]).flatMap(type => Array.from(this._getSuperClasses(type))));
			this._types.set(iri, types);
		}

		return types;
	}

	/**
	 * Get a class with its superclasses, followed along `rdfs:subClassOf` in all graphs.
	 * @param type The IRI of the class.
	 * @returns The IRIs of the class and its superclasses.
	 */
	private _getSuperClasses(type: string): ReadonlySet<string> {
		let classes = this._superClasses.get(type);

		if (!classes) {
			classes = getClassWithSuperClasses(this._store, type);
			this._superClasses.set(type, classes);
		}

		return classes;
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
 * Get the IRI of a value, as values are counted by.
 * @param value The value.
 * @returns The IRI, or `undefined` for a blank node or a literal.
 */
function _getIri(value: Quad_Object): string | undefined {
	return value.termType === 'NamedNode' ? value.value : undefined;
}

/**
 * Get the datatype of a value, as literals are counted by.
 * @param value The value.
 * @returns The IRI of the datatype, or `undefined` for a value that is no literal.
 */
function _getDatatype(value: Quad_Object): string | undefined {
	return value.termType === 'Literal' ? value.datatype.value : undefined;
}
