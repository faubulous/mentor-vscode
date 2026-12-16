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
	 * Whether the row takes class expressions or data ranges.
	 */
	kind: ClassExpressionKind;

	/**
	 * The text, typed in the Manchester syntax.
	 */
	text: string;

	/**
	 * Where the caret stands in the text, which asks what may be written there.
	 */
	caret?: number;

	/**
	 * The anchor of the written value the text edits, which an unchanged expression refers to;
	 * none for a new value.
	 */
	anchor?: number;
}

/**
 * Reads the text of a class expression or data range of a row, typed in the Manchester syntax. The
 * form editor implements it over the webview message channel, as only the host knows the names of
 * the document and what they stand for.
 */
export interface IClassExpressionService {
	/**
	 * Read the text of a class expression of a row.
	 * @param request The text and where it stands.
	 * @returns The values the text states where it reads without problems, its tokens, its
	 * problems and what may be written at the caret.
	 */
	read(request: ClassExpressionRequest): Promise<ClassExpressionTextRead>;
}
