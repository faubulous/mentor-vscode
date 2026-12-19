import { findNodeAtLocation, getNodeValue, Node, parseTree, ParseError, printParseErrorCode } from 'jsonc-parser';
import { isSafeRelativePath, normalizeGlobPattern } from '@src/utilities/glob';
import { ConfigurationProblem } from './configuration-problem';
import { DEFAULT_MAX_FILE_STATEMENTS } from './repository-configuration';
import { RepositoryConfigurationParseResult } from './repository-configuration-parse-result';
import { ShapesScope } from './shapes-scope';
import { ValidationExclusion } from './validation-exclusion';
import { ValidationSeverity } from './validation-severity';
import { ValidationSuppression } from './validation-suppression';

/**
 * The severities a severity override may name.
 */
const VALIDATION_SEVERITIES: readonly ValidationSeverity[] = ['Violation', 'Warning', 'Info'];

/**
 * A constraint component by its `sh:` name, or a PascalCase code of Mentor's own checks.
 */
const CONSTRAINT_PATTERN = /^(sh:[A-Z][A-Za-z]*ConstraintComponent|[A-Z][A-Za-z]+)$/;

/**
 * An absolute IRI: a scheme and no characters an IRI cannot contain.
 */
const ABSOLUTE_IRI_PATTERN = /^[A-Za-z][A-Za-z0-9+.-]*:[^\s<>"{}|\\^`]+$/;

/**
 * Parses the text of `.mentor/config.json` into a repository configuration.
 *
 * The file as a whole is invalid when it is not JSON or when a section has the wrong type; then
 * there is no configuration, and the caller keeps the last valid one. A single invalid entry is
 * reported as a problem and left out, so the rest of the file still applies. Keys this version of
 * Mentor does not know are ignored; the contributed JSON schema reports them.
 */
export class RepositoryConfigurationParser {
	/**
	 * Parses the configuration file.
	 * @param text The text of the file.
	 * @returns The configuration without invalid entries, and the problems.
	 */
	parse(text: string): RepositoryConfigurationParseResult {
		const errors: ParseError[] = [];
		const root = parseTree(text, errors, { disallowComments: true, allowTrailingComma: false });

		if (errors.length > 0 || !root) {
			return { problems: errors.map(error => this._toSyntaxProblem(error)) };
		}

		if (root.type !== 'object') {
			return { problems: [this._createProblem(root, 'The configuration must be a JSON object.', 'file')] };
		}

		const validation = findNodeAtLocation(root, ['validation']);

		if (validation && validation.type !== 'object') {
			return { problems: [this._createProblem(validation, 'The validation section must be an object.', 'file')] };
		}

		const lists = ['scopes', 'exclusions', 'suppressions'].map(key => validation ? findNodeAtLocation(validation, [key]) : undefined);
		const notList = lists.find(list => list && list.type !== 'array');

		if (notList) {
			return { problems: [this._createProblem(notList, 'Scopes, exclusions and suppressions must be lists.', 'file')] };
		}

		const problems: ConfigurationProblem[] = [];
		const [scopeNodes, exclusionNodes, suppressionNodes] = lists.map(list => list?.children ?? []);

		const configuration = {
			validation: {
				scopes: this._readEntries(scopeNodes, problems, node => this._readScope(node)),
				exclusions: this._readEntries(exclusionNodes, problems, node => this._readExclusion(node)),
				suppressions: this._readEntries(suppressionNodes, problems, node => this._readSuppression(node)),
				maxFileStatements: this._readMaxFileStatements(validation, problems),
			},
		};

		return { configuration, problems };
	}

	/**
	 * Reads the entries of a list, leaving out and reporting the invalid ones.
	 * @param nodes The entry nodes.
	 * @param problems Collects the problems.
	 * @param read Reads one entry; returns a message when it is invalid.
	 * @returns The valid entries.
	 */
	private _readEntries<T>(nodes: Node[], problems: ConfigurationProblem[], read: (node: Node) => T | string): T[] {
		const entries: T[] = [];

		for (const node of nodes) {
			const entry = node.type === 'object' ? read(node) : 'An entry must be an object.';

			if (typeof entry === 'string') {
				problems.push(this._createProblem(node, entry));
			} else {
				entries.push(entry);
			}
		}

		return entries;
	}

	/**
	 * Reads a scope entry.
	 * @param node The entry node.
	 * @returns The scope, or a message when it is invalid.
	 */
	private _readScope(node: Node): ShapesScope | string {
		const shapes = this._readGlobs(node, 'shapes');
		const files = this._readGlobs(node, 'files');

		if (!shapes || !files) {
			return 'A scope needs "shapes" and "files": non-empty lists of paths or globs relative to the workspace root, without "..".';
		}

		return { shapes, files, reason: this._readString(node, 'reason') };
	}

	/**
	 * Reads an exclusion entry: of shapes graphs, of a single shape, or of data.
	 * @param node The entry node.
	 * @returns The exclusion, or a message when it is invalid.
	 */
	private _readExclusion(node: Node): ValidationExclusion | string {
		const reason = this._readString(node, 'reason');
		const kinds = ['shapes', 'shape', 'data'].filter(key => findNodeAtLocation(node, [key]) !== undefined);

		if (kinds.length !== 1) {
			return 'An exclusion has exactly one of "shapes" (shapes graphs), "shape" (one shape IRI) or "data" (files left out of the workspace graph).';
		}

		if (kinds[0] === 'data') {
			const data = this._readGlobs(node, 'data');

			return data ? { kind: 'data', data, reason } : '"data" must be a non-empty list of globs relative to the workspace root.';
		}

		const files = this._readGlobs(node, 'files');

		if (!files) {
			return 'An exclusion of shapes needs "files": a non-empty list of globs relative to the workspace root.';
		}

		if (kinds[0] === 'shapes') {
			const shapes = this._readGlobs(node, 'shapes');

			return shapes ? { kind: 'shapesGraph', shapes, files, reason } : '"shapes" must be a non-empty list of paths or globs relative to the workspace root.';
		}

		const shape = this._readIri(node, 'shape');

		return shape ? { kind: 'shape', shape, files, reason } : '"shape" must be the full IRI of a shape.';
	}

	/**
	 * Reads a suppression entry: of one result, or a severity override.
	 * @param node The entry node.
	 * @returns The suppression, or a message when it is invalid.
	 */
	private _readSuppression(node: Node): ValidationSuppression | string {
		const shape = this._readIri(node, 'shape');
		const reason = this._readString(node, 'reason');

		if (!shape) {
			return 'A suppression needs "shape": the full IRI of a shape.';
		}

		if (findNodeAtLocation(node, ['severity']) !== undefined) {
			return this._readSeverityOverride(node, shape, reason);
		}

		const focusNode = this._readIri(node, 'focusNode');
		const constraint = this._readString(node, 'constraint');
		const path = this._readString(node, 'path');

		if (!focusNode) {
			return 'A suppression of a result needs "focusNode": the full IRI of the focus node. Results on blank nodes are suppressed by a severity override or an exclusion.';
		}

		if (!constraint || !CONSTRAINT_PATTERN.test(constraint)) {
			return 'A suppression of a result needs "constraint": a constraint component such as "sh:MinCountConstraintComponent", or a code such as "NonconformingIri".';
		}

		return { kind: 'result', focusNode, shape, constraint, path, reason };
	}

	/**
	 * Reads a severity override.
	 * @param node The entry node.
	 * @param shape The shape IRI.
	 * @param reason The reason, if any.
	 * @returns The override, or a message when it is invalid.
	 */
	private _readSeverityOverride(node: Node, shape: string, reason: string | undefined): ValidationSuppression | string {
		const severity = this._readString(node, 'severity');

		if (!VALIDATION_SEVERITIES.includes(severity as ValidationSeverity)) {
			return '"severity" must be "Violation", "Warning" or "Info".';
		}

		const hasFiles = findNodeAtLocation(node, ['files']) !== undefined;
		const files = hasFiles ? this._readGlobs(node, 'files') : undefined;

		if (hasFiles && !files) {
			return '"files" must be a non-empty list of globs relative to the workspace root.';
		}

		return { kind: 'severity', shape, severity: severity as ValidationSeverity, files, reason };
	}

	/**
	 * Reads `validation.maxFileStatements`, reporting a value that is not a positive integer.
	 * @param validation The validation section, if any.
	 * @param problems Collects the problems.
	 * @returns The limit, or the default.
	 */
	private _readMaxFileStatements(validation: Node | undefined, problems: ConfigurationProblem[]): number {
		const node = validation ? findNodeAtLocation(validation, ['maxFileStatements']) : undefined;

		if (!node) {
			return DEFAULT_MAX_FILE_STATEMENTS;
		}

		const value = getNodeValue(node);

		if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
			problems.push(this._createProblem(node, '"maxFileStatements" must be a positive whole number.'));

			return DEFAULT_MAX_FILE_STATEMENTS;
		}

		return value;
	}

	/**
	 * Reads a non-empty list of safe relative paths or globs.
	 * @param node The entry node.
	 * @param key The key of the list.
	 * @returns The list, or `undefined` when it is missing or invalid.
	 */
	private _readGlobs(node: Node, key: string): string[] | undefined {
		const child = findNodeAtLocation(node, [key]);
		const value = child ? getNodeValue(child) : undefined;

		if (!Array.isArray(value) || value.length === 0) {
			return undefined;
		}

		const valid = value.every(item => typeof item === 'string' && normalizeGlobPattern(item) !== '' && isSafeRelativePath(normalizeGlobPattern(item)));

		return valid ? value : undefined;
	}

	/**
	 * Reads an absolute IRI.
	 * @param node The entry node.
	 * @param key The key of the IRI.
	 * @returns The IRI, or `undefined` when it is missing or not an absolute IRI.
	 */
	private _readIri(node: Node, key: string): string | undefined {
		const value = this._readString(node, key);

		return value && ABSOLUTE_IRI_PATTERN.test(value) ? value : undefined;
	}

	/**
	 * Reads a string.
	 * @param node The entry node.
	 * @param key The key of the string.
	 * @returns The string, or `undefined` when it is missing or not a string.
	 */
	private _readString(node: Node, key: string): string | undefined {
		const child = findNodeAtLocation(node, [key]);
		const value = child ? getNodeValue(child) : undefined;

		return typeof value === 'string' ? value : undefined;
	}

	/**
	 * Creates a problem about a node.
	 * @param node The node.
	 * @param message The message.
	 * @param kind What the problem is about; an entry by default.
	 */
	private _createProblem(node: Node, message: string, kind: ConfigurationProblem['kind'] = 'entry'): ConfigurationProblem {
		return { kind, message, offset: node.offset, length: node.length };
	}

	/**
	 * Creates the problem of a JSON syntax error.
	 * @param error The parse error.
	 */
	private _toSyntaxProblem(error: ParseError): ConfigurationProblem {
		return { kind: 'syntax', message: `Invalid JSON: ${printParseErrorCode(error.error)}.`, offset: error.offset, length: error.length };
	}
}
