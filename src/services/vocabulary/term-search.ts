import type { BlankNode, NamedNode } from '@rdfjs/types';

/**
 * How many terms a picker of the form editor and the completion of the text editor ask for.
 */
export const TERM_SEARCH_LIMIT = 50;

/**
 * The type of terms a search targets, by the place the picked term takes in a statement: the
 * predicates of statements, the classes a resource is typed with, the resources a value refers to,
 * or the datatypes of literals. A picker of the form editor and the completion of the text editor
 * search by it.
 */
export type TermSearchTargetType = 'predicate' | 'class' | 'resource' | 'datatype';

/**
 * Where a term a picker offers comes from, which ranks it: the document itself, a vocabulary whose
 * namespace the document declares, or another vocabulary of the workspace.
 */
export type TermSource = 'document' | 'declared' | 'workspace';

/**
 * How relevant a term a picker offers is to the statement it is picked for, which ranks it before
 * anything else, and which a picker narrows its list to where any relevant term matches:
 * - `required`: a predicate the schema requires that the resource does not have yet;
 * - `expected`: a term the schema expects, by a shape, a restriction, a domain or a range;
 * - `used`: a term the document uses in the same place, such as a predicate of other resources of
 *   the same type, or a value of the same predicate;
 * - `general`: a term nothing tells about, such as a predicate without a domain;
 * - `other`: a term the schema expects elsewhere, such as a predicate whose domain is another class.
 */
export type TermRelevance = 'required' | 'expected' | 'used' | 'general' | 'other';

/**
 * How often a predicate occurs on a resource, as the schema tells it.
 */
export interface TermCardinality {
	/**
	 * The least number of values.
	 */
	min?: number;

	/**
	 * The greatest number of values.
	 */
	max?: number;
}

/**
 * How relevant a term is to the statement it is picked for, and the marks a picker shows for it.
 */
export interface TermRelevanceData {
	/**
	 * How relevant the term is.
	 */
	relevance: TermRelevance;

	/**
	 * How often the document uses the term in the same place: the resources of the same type that
	 * use a predicate, the statements with a value, the resources with a type, or the literals with
	 * a datatype.
	 */
	usageCount?: number;

	/**
	 * How often a predicate occurs on a resource, where the schema tells it.
	 */
	cardinality?: TermCardinality;

	/**
	 * Whether the resource has as many values of a predicate as the schema allows.
	 */
	atMaximum?: boolean;

	/**
	 * The position of a predicate among the others of its form, from `sh:order`.
	 */
	order?: number;

	/**
	 * Whether the term is in the namespace of the document's own terms: that of its empty prefix,
	 * else the one most of its resources are named in. Such terms are offered right after the
	 * required ones, and never narrowed away.
	 */
	ownNamespace?: boolean;
}

/**
 * The statement a picker picks a term for: the resource, and for a value its predicate, by which
 * the relevant terms are ranked first.
 */
export interface TermSearchStatement {
	/**
	 * The resource the statement is about, where it is named, as a variable of a query is not.
	 */
	subject?: NamedNode | BlankNode;

	/**
	 * The IRI of the predicate, where a value is picked.
	 */
	predicate?: string;
}

/**
 * A term as an option of a picker shows it, with how relevant it is where the search was told the
 * statement it is picked for.
 */
export interface ResourceOptionData extends Partial<TermRelevanceData> {
	/**
	 * The IRI of the term.
	 */
	subject: NamedNode;

	/**
	 * The label of the term, as the cards show it.
	 */
	label: string;

	/**
	 * The prefixed name of the term, with the prefixes of the document or the one it would declare.
	 */
	prefixedName?: string;

	/**
	 * The glyph of the term, by its types.
	 */
	iconName?: string;

	/**
	 * Where the term comes from.
	 */
	source: TermSource;

	/**
	 * The name of the term in the Manchester syntax as the form shows it, its label where it has
	 * one, where the search asked for it.
	 */
	manchesterName?: string;

	/**
	 * The name of the term in the Manchester syntax that names no other term, its label only where
	 * no other term has it, where the search asked for it.
	 */
	manchesterUniqueName?: string;

	/**
	 * The prefix the document would declare for the namespace of the term to write it by its
	 * prefixed name, where the document declares none for it.
	 */
	missingPrefix?: {
		/**
		 * The prefix, without the colon.
		 */
		prefix: string;

		/**
		 * The namespace IRI.
		 */
		namespace: string;
	};
}

/**
 * A search of terms, as a picker of the form editor and the completion of the text editor search:
 * the terms of a type that match typed text, the relevant ones to the statement first where it is
 * told, and only those where any of them matches.
 */
export interface TermSearch {
	/**
	 * The type of terms searched for.
	 */
	targetType: TermSearchTargetType;

	/**
	 * The typed text, matched against the label, the local name and the prefixed name of a term.
	 */
	text: string;

	/**
	 * How many terms are returned at most.
	 */
	limit: number;

	/**
	 * The statement the terms are picked for, whose relevant terms come first.
	 */
	statement?: TermSearchStatement;

	/**
	 * Whether the terms are named in the Manchester syntax as well, as the text of a class
	 * expression inserts them.
	 */
	manchester?: boolean;
}
