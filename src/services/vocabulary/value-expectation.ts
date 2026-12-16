import { Quad_Object } from '@rdfjs/types';

/**
 * What the schema expects of the values of a predicate: the kind of term, the datatypes, classes
 * and languages they have, and the terms they are chosen from.
 */
export interface ValueExpectation {
	/**
	 * Whether the values are literals or resources; `undefined` where the schema mixes both or tells
	 * neither.
	 */
	readonly kind?: 'literal' | 'resource';

	/**
	 * The IRIs of the datatypes of literal values, from `sh:datatype`, data ranges and ranges.
	 */
	readonly datatypes: readonly string[];

	/**
	 * The IRIs of the classes resource values are instances of, from `sh:class`, class
	 * restrictions and ranges.
	 */
	readonly classes: readonly string[];

	/**
	 * The terms the values are chosen from, from `sh:in` and `owl:hasValue`.
	 */
	readonly members: readonly Quad_Object[];

	/**
	 * The language tags of literal values, from `sh:languageIn`.
	 */
	readonly languages: readonly string[];

	/**
	 * The IRIs of the node shapes resource values conform to, from `sh:node`.
	 */
	readonly nodeShapes: readonly string[];
}

/**
 * An expectation that tells nothing about the values.
 */
export const EMPTY_VALUE_EXPECTATION: ValueExpectation = {
	datatypes: [],
	classes: [],
	members: [],
	languages: [],
	nodeShapes: []
};

/**
 * Indicate whether an expectation tells anything about the values.
 * @param values The expectation.
 * @returns `true` where it names no kind, datatype, class, member, language or node shape.
 */
export function isEmptyValueExpectation(values: ValueExpectation): boolean {
	return values.kind === undefined
		&& values.datatypes.length === 0
		&& values.classes.length === 0
		&& values.members.length === 0
		&& values.languages.length === 0
		&& values.nodeShapes.length === 0;
}

/**
 * Join what several sources expect of the same values: the datatypes, classes, members,
 * languages and node shapes of all, each once; a kind only where all that name one agree.
 * @param expectations The expectations.
 * @returns The joined expectation.
 */
export function mergeValueExpectations(expectations: readonly ValueExpectation[]): ValueExpectation {
	const kinds = new Set(expectations.flatMap(values => values.kind ? [values.kind] : []));
	const [kind] = kinds;
	const members = new Map<string, Quad_Object>();

	for (const values of expectations) {
		for (const member of values.members) {
			members.set(`${member.termType}:${member.value}`, member);
		}
	}

	return {
		kind: kinds.size === 1 ? kind : undefined,
		datatypes: _distinct(expectations.flatMap(values => values.datatypes)),
		classes: _distinct(expectations.flatMap(values => values.classes)),
		members: Array.from(members.values()),
		languages: _distinct(expectations.flatMap(values => values.languages)),
		nodeShapes: _distinct(expectations.flatMap(values => values.nodeShapes))
	};
}

/**
 * Create the expectation of values chosen from a list of terms: the terms as members, and the kind
 * where all are literals or all are resources.
 * @param members The terms.
 * @returns The expectation.
 */
export function createMemberExpectation(members: readonly Quad_Object[]): ValueExpectation {
	const kinds = new Set(members.map(member => member.termType === 'Literal' ? 'literal' : 'resource'));
	const [kind] = kinds;

	return { ...EMPTY_VALUE_EXPECTATION, kind: kinds.size === 1 ? kind : undefined, members };
}

/**
 * The items of a list, each once, in the order they were first read.
 * @param items The items.
 * @returns The distinct items.
 */
function _distinct(items: readonly string[]): string[] {
	return Array.from(new Set(items));
}
