import { BlankNode, NamedNode } from '@rdfjs/types';
import { ClassExpressionTextRead } from '@src/services/editing/class-expression-text-reader';
import { ClassExpressionKind } from '@src/services/vocabulary/predicate-range';

/**
 * The text of a class expression or data range of a row to read, and where it stands.
 */
export interface ClassExpressionRequest {
	/**
	 * The resource of the row.
	 */
	subject: NamedNode | BlankNode;

	/**
	 * The IRI of the predicate of the row.
	 */
	predicate: string;

	/**
	 * Whether the row takes class expressions or data ranges; none for a row of resources that
	 * takes names only.
	 */
	kind?: ClassExpressionKind;

	/**
	 * The text, typed in the Manchester syntax.
	 */
	text: string;

	/**
	 * Where the caret stands in the text, which asks what may be written there.
	 */
	caret?: number;

	/**
	 * The anchors of the written values the text edits, which an unchanged value refers to; none
	 * for new values only.
	 */
	anchors?: number[];

	/**
	 * The IRI each name the text was shown or inserted with stands for, by name, so a label that
	 * names several resources reads as the one it was shown for.
	 */
	names?: Record<string, string>;
}

/**
 * Reads the text of the values of a row, typed in the Manchester syntax and separated by commas. The
 * form editor implements it over the webview message channel, as only the host knows the names of
 * the document and what they stand for.
 */
export interface IClassExpressionService {
	/**
	 * Read the text of the values of a row.
	 * @param request The text and where it stands.
	 * @returns The values the text states where it reads without problems, its tokens, its
	 * problems and what may be written at the caret.
	 */
	read(request: ClassExpressionRequest): Promise<ClassExpressionTextRead>;
}
