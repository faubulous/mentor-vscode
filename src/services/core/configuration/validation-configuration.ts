import { ShapesScope } from './shapes-scope';
import { ValidationExclusion } from './validation-exclusion';
import { ValidationSuppression } from './validation-suppression';

/**
 * The `validation` section of the repository configuration.
 */
export interface ValidationConfiguration {
	/**
	 * The scopes that restrict shapes graphs to some files.
	 */
	readonly scopes: readonly ShapesScope[];

	/**
	 * The exclusions of shapes graphs, shapes and data.
	 */
	readonly exclusions: readonly ValidationExclusion[];

	/**
	 * The suppressions of results and severities.
	 */
	readonly suppressions: readonly ValidationSuppression[];

	/**
	 * The most asserted statements a file may have to be validated.
	 */
	readonly maxFileStatements: number;
}
