import { Literal, NamedNode } from '@rdfjs/types';
import { StatementValue } from '@src/services/editing/statement-value';
import { ManchesterExpressionData, TermData } from '../form-editor-model';

/**
 * A blank node or a list read from pasted text, with all it holds.
 */
export type PastedNodeValue = Extract<StatementValue, { kind: 'node' | 'list' }>;

/**
 * One value of a statement row while it is edited: a value as it is written in the document,
 * kept by its anchor, or a term the user typed or changed, which is written anew. A changed term
 * remembers the written value it takes the place of, so typing the original text again restores it.
 * A new blank node the row is to write in place, as `[` starts one, is a term of a blank node with
 * its type, once one is chosen; it is written with its type, and not at all without one. A copy of
 * a written value, as Duplicate makes, is a new blank node too, written as a copy of the value's
 * text. A pasted node or list is a new blank node too, written with all the pasted text states; one
 * read from the text of a class expression keeps that text, which its field shows until the
 * document writes it, as a resource read from the text of the values of a row keeps its name.
 * Once an edit writing a new node is sent, it is found among the blank nodes the document then
 * writes. A list the document writes whose items are edited keeps its place and carries the
 * items it is to be written with.
 */
export type RowValue =
	| { kind: 'written'; view: TermData; items?: readonly ListItemValue[] }
	| { kind: 'term'; term: TermData['term']; replaces?: TermData; name?: ManchesterExpressionData; node?: { type?: NamedNode; copyOf?: TermData; pasted?: PastedNodeValue; manchester?: ManchesterExpressionData; sent?: boolean } };

/**
 * An item of a list whose items are edited: an item as the document writes it, kept by its
 * anchor with its text, nested statements and comments, or a new term.
 */
export type ListItemValue =
	| { kind: 'written'; view: TermData }
	| { kind: 'term'; term: NamedNode | Literal };
