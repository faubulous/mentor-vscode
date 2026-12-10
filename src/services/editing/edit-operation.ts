/**
 * The mutations the form editor can request. Consumed by the edit synthesis layer, which
 * turns them into minimal text edits. Free of imports from 'vscode'; the RDF/JS terms in them
 * cross from the webview as plain data and are revived on arrival.
 */

import { BlankNode, NamedNode } from '@rdfjs/types';
import { CommentAnchor } from './comment-anchor';
import { StatementValue } from './statement-value';

/**
 * A single mutation of the document.
 */
export type EditOperation =
	/**
	 * Make `values` the values of a predicate of the subject, in the syntax of the document. Written
	 * values that are not listed go with their nested statements; listed ones stay where they are
	 * written. A new value is written next to the listed value before it, else before the one after
	 * it, else in the place of the first value that goes, else as a new predicate of the subject.
	 * Written values keep their order relative to values written elsewhere, such as in another
	 * block or graph; within one statement they take the order given. No values removes the
	 * predicate. A predicate the subject does not carry yet is written next to the predicate the
	 * position names, before its first statement or after its last, and where the position is
	 * absent or names a predicate the subject does not carry, after the last predicate.
	 */
	| { op: 'setValues'; subject: NamedNode | BlankNode; predicate: string; values: StatementValue[]; position?: { target: string; placement: 'before' | 'after' } }
	/**
	 * Write the values of a predicate of the subject under another predicate, which the subject
	 * must not carry yet.
	 */
	| { op: 'setPredicate'; subject: NamedNode | BlankNode; predicate: string; newPredicate: string }
	/**
	 * Write the statement of a predicate of the subject before or after the statement of another
	 * of its predicates, with the comments written above it and the comment ending its line. Both
	 * predicates must be written once, in the same block; the separators and line breaks of the
	 * block stay where they are.
	 */
	| { op: 'moveProperty'; subject: NamedNode | BlankNode; predicate: string; target: string; placement: 'before' | 'after' }
	/**
	 * Move a written value of a predicate of the subject before or after another written value of
	 * the same predicate. Values of one statement change their order there; a value written in a
	 * statement of its own moves with that statement, with the comments written above it, next to
	 * the statement of the other value in the same block.
	 */
	| { op: 'moveValue'; subject: NamedNode | BlankNode; predicate: string; anchor: number; target: number; placement: 'before' | 'after' }
	/**
	 * Remove a resource described at the top level of the document: every block of statements about
	 * it goes as a whole, with the blank nodes written in it and the comments directly above it.
	 * Statements of other resources that refer to it stay.
	 */
	| { op: 'removeResource'; subject: NamedNode | BlankNode }
	/**
	 * Declare a prefix for a namespace, written like the declarations of the document: after them,
	 * or in alphabetical order where the settings keep them sorted. The prefix is used by the terms
	 * the other operations of the same action write, wherever it is listed among them. Declaring a
	 * prefix the document already declares for the namespace changes nothing.
	 */
	| { op: 'declarePrefix'; prefix: string; namespace: string }
	/**
	 * Give a prefix the document declares another name: its declarations and every prefixed name
	 * written with it take the new prefix, so no statement changes. The document must not declare
	 * the new prefix yet.
	 */
	| { op: 'renamePrefix'; prefix: string; newPrefix: string }
	/**
	 * Remove the declarations of a prefix, with their lines where they are written on lines of
	 * their own. No prefixed name may be written with the prefix.
	 */
	| { op: 'removePrefix'; prefix: string }
	/**
	 * Declare a prefix the document declares once for another namespace: only the declaration
	 * changes, so the terms written with the prefix name IRIs of the new namespace.
	 */
	| { op: 'setNamespace'; prefix: string; namespace: string }
	/**
	 * Move the line of the declaration of a prefix before or after the line of the declaration of
	 * another. Both must be declared once, each on a line of its own.
	 */
	| { op: 'movePrefix'; prefix: string; target: string; placement: 'before' | 'after' }
	/**
	 * Make `lines` the lines of the comment at an anchor: they replace the run written there, or
	 * are written where it would stand, each as a comment line. A line is given as its Markdown
	 * text, which is written after `# `, an empty one as `#` alone. No lines remove the run with
	 * one blank line beside it.
	 */
	| { op: 'setComment'; at: CommentAnchor; lines: string[] }
	/**
	 * Write a comment of its own, a blank line apart from what is around it: before the run of
	 * the comments above a resource of its own with the given index, or directly above the resource
	 * when no run is given, or at the end of the document when no resource is given. The lines are
	 * given as for `setComment`.
	 */
	| { op: 'addComment'; before?: { subject: NamedNode | BlankNode; run?: number }; lines: string[] }
	/**
	 * Describe a new resource by its types, in a block of its own a blank line apart from what is
	 * around it: above the comments over a resource of its own, else directly above the resource,
	 * or at the end of the document when no resource is given. Where a run is given, it goes before
	 * the run of the comments above the resource with that index, or directly above the resource,
	 * below its comments, where it has no run of that index. The document must not describe the
	 * resource yet.
	 */
	| { op: 'addResource'; subject: NamedNode; types: NamedNode[]; before?: NamedNode | BlankNode; run?: number }
	/**
	 * Write pasted Turtle as it is, in a block of its own a blank line apart from what is around it,
	 * where `addResource` writes a new resource. The text is read with the prefixes the document
	 * declares, and every statement it states is expected to be added.
	 */
	| { op: 'pasteResources'; text: string; before?: NamedNode | BlankNode; run?: number }
	/**
	 * Move a resource described at the top level of the document one place up or down among the
	 * resources: its block, with the comments above it, changes places with the block of the
	 * resource before or after it, with the comments above that one. Both must be described in one
	 * block each, with nothing but blank lines between them.
	 */
	| { op: 'moveResource'; subject: NamedNode | BlankNode; direction: 'up' | 'down' }
	/**
	 * Move a resource described at the top level of the document, with the comments above it, to
	 * another place among the resources: where `addResource` writes a new resource before the
	 * resource given, or at the end of the document where none is given. It must be described in
	 * one block, a blank line apart from what is around it afterwards.
	 */
	| { op: 'moveResourceTo'; subject: NamedNode | BlankNode; before?: NamedNode | BlankNode; run?: number }
	/**
	 * Move a run of the comments above a resource of its own, or of those closing the document, one
	 * place up or down among the runs and the resources of the document: it changes places with the
	 * run or the block of statements next to it.
	 */
	| { op: 'moveComment'; at: Extract<CommentAnchor, { kind: 'resource' | 'document' }>; direction: 'up' | 'down' }
	/**
	 * Move the comment at an anchor to another anchor, such as from above a value to above another
	 * value of the same predicate: its lines are cut out and written where the other anchor names,
	 * after the comment written there where that place comes first in the document, else before it.
	 */
	| { op: 'moveCommentTo'; at: CommentAnchor; to: CommentAnchor };

