import { ValueExpectation } from './value-expectation';

/**
 * Where the schema expects a predicate on a resource from: a SHACL property shape of one of its
 * types, an OWL restriction of one of its classes, or the `rdfs:domain` of the predicate.
 */
export type PropertyExpectationSource = 'shape' | 'restriction' | 'domain';

/**
 * What the schema expects of a predicate on a resource of given types: how often it occurs, where
 * a form places it, and what its values are.
 */
export interface PropertyExpectation {
	/**
	 * The IRI of the predicate.
	 */
	readonly predicate: string;

	/**
	 * Where the expectation was read from, each once.
	 */
	readonly sources: readonly PropertyExpectationSource[];

	/**
	 * The least number of values, from `sh:minCount`, `owl:someValuesFrom` and the minimum
	 * cardinalities; the highest where several tell one.
	 */
	readonly minCount?: number;

	/**
	 * The greatest number of values, from `sh:maxCount` and the maximum cardinalities; the lowest
	 * where several tell one.
	 */
	readonly maxCount?: number;

	/**
	 * The position of the predicate among the others of its form, from `sh:order`.
	 */
	readonly order?: number;

	/**
	 * The IRI of the group of the form the predicate belongs to, from `sh:group`.
	 */
	readonly group?: string;

	/**
	 * The name a form shows for the predicate, from `sh:name`.
	 */
	readonly name?: string;

	/**
	 * What the values of the predicate are expected to be.
	 */
	readonly values: ValueExpectation;
}
