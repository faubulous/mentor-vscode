import { ValidationSeverity } from './validation-severity';

/**
 * A suppression of one result, identified by its focus node, the shape that reported it, the
 * constraint component (or, for IRI and value results, the code) and the path.
 */
export interface ResultSuppression {
	/**
	 * The kind of suppression.
	 */
	readonly kind: 'result';

	/**
	 * The IRI of the focus node.
	 */
	readonly focusNode: string;

	/**
	 * The IRI of the shape that reported the result.
	 */
	readonly shape: string;

	/**
	 * The constraint component by its `sh:` name, or the code of an IRI or value result.
	 */
	readonly constraint: string;

	/**
	 * The path of the result, where it has one.
	 */
	readonly path?: string;

	/**
	 * Why the result is accepted.
	 */
	readonly reason?: string;
}

/**
 * A suppression that reports the results of a shape at another severity, optionally only in some
 * files.
 */
export interface SeverityOverride {
	/**
	 * The kind of suppression.
	 */
	readonly kind: 'severity';

	/**
	 * The IRI of the shape.
	 */
	readonly shape: string;

	/**
	 * The severity its results are reported at.
	 */
	readonly severity: ValidationSeverity;

	/**
	 * The files the override holds for, as globs relative to the workspace root; all files when
	 * absent.
	 */
	readonly files?: readonly string[];

	/**
	 * Why the severity is changed.
	 */
	readonly reason?: string;
}

/**
 * One of the two kinds of suppression of the repository configuration. The kinds are kept in one
 * file because they only exist as members of this union.
 */
export type ValidationSuppression = ResultSuppression | SeverityOverride;
