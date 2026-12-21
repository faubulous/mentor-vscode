import { PropertyValue } from './property-value';

/**
 * What fixing the IRI and value results of a resource writes: the values its value shapes
 * generate, and the IRI it is renamed to.
 */
export interface ResourceFix {
	/**
	 * The IRI of the resource as the document names it now.
	 */
	readonly subject: string;

	/**
	 * The IRI the resource is renamed to, if it is renamed.
	 */
	readonly newIri?: string;

	/**
	 * The values that are added, or that replace the values of their property.
	 */
	readonly values: readonly PropertyValue[];
}
