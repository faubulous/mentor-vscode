import { PropertyExpectation } from './property-expectation';

/**
 * What the schema expects of a resource of given types: one expectation per predicate, ordered by
 * `sh:order` and then by where they were read. Immutable; it does not read the store.
 */
export class PropertySchema {
	/**
	 * A schema that expects nothing.
	 */
	static readonly EMPTY = new PropertySchema([], []);

	/**
	 * The expectation of each predicate.
	 */
	private readonly _expectationsByPredicate: ReadonlyMap<string, PropertyExpectation>;

	/**
	 * Create a schema.
	 * @param _types The IRIs of the types of the resource with their superclasses.
	 * @param _expectations The expectations, one per predicate, in their order.
	 */
	constructor(private readonly _types: readonly string[], private readonly _expectations: readonly PropertyExpectation[]) {
		this._expectationsByPredicate = new Map(_expectations.map(expectation => [expectation.predicate, expectation]));
	}

	/**
	 * Get the types the schema was read for.
	 * @returns The IRIs of the types of the resource with their superclasses.
	 */
	getTypes(): readonly string[] {
		return this._types;
	}

	/**
	 * Get the expectations of all predicates.
	 * @returns The expectations, in their order.
	 */
	getExpectations(): readonly PropertyExpectation[] {
		return this._expectations;
	}

	/**
	 * Get the expectation of a predicate.
	 * @param predicate The IRI of the predicate.
	 * @returns The expectation, or `undefined` where the schema expects nothing of the predicate.
	 */
	getExpectation(predicate: string): PropertyExpectation | undefined {
		return this._expectationsByPredicate.get(predicate);
	}
}
