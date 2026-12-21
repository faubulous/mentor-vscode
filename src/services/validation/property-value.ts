import type * as rdfjs from '@rdfjs/types';

/**
 * A value of a property of a resource, such as one a value shape generates.
 */
export interface PropertyValue {
	/**
	 * The IRI of the property.
	 */
	readonly predicate: string;

	/**
	 * The value.
	 */
	readonly value: rdfjs.Term;
}
