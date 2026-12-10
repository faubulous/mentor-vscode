import { BlankNode, NamedNode } from '@rdfjs/types';
import { PastedProperty } from '@src/services/editing/statement-text-serializer';
import { StatementValue } from '@src/services/editing/statement-value';

/**
 * Puts what the form copies on the clipboard as Turtle and reads pasted Turtle back: the values of
 * a box as an object list, a row as one statement and a card as the blocks of its resource. The
 * form editor implements it over the webview message channel, as only the host knows how the
 * document writes its statements and can reach the clipboard.
 */
export interface IFormClipboardService {
	/**
	 * Put values on the clipboard: the values the document writes as they are written, and new
	 * values as the document would write them.
	 * @param values The values, in order.
	 * @param version The version of the document the anchors of the values are of.
	 */
	copy(values: readonly StatementValue[], version: number): void;

	/**
	 * Read pasted text as values, with the prefixes the document declares.
	 * @param text The text.
	 * @returns The values, or `undefined` where the text is no object list.
	 */
	readPasted(text: string): Promise<StatementValue[] | undefined>;

	/**
	 * Put a resource on the clipboard as the blocks of statements the document writes about it, and
	 * remove it from the document where it is cut.
	 * @param resource The resource.
	 * @param cut Whether the resource is removed once it is copied.
	 */
	copyResource(resource: NamedNode | BlankNode, cut: boolean): void;

	/**
	 * Put the values of a property on the clipboard as one statement.
	 * @param statement The subject, the predicate and the values.
	 * @param version The version of the document the anchors of the values are of.
	 */
	copyStatement(statement: { subject: NamedNode | BlankNode; predicate: string; values: readonly StatementValue[] }, version: number): void;

	/**
	 * Read pasted text as the properties of the first resource it describes, with the prefixes the
	 * document declares.
	 * @param text The text.
	 * @returns The properties, or `undefined` where the text is no Turtle.
	 */
	readPastedProperties(text: string): Promise<PastedProperty[] | undefined>;

	/**
	 * Read the text on the clipboard, as Paste in a menu does.
	 * @returns The text.
	 */
	readText(): Promise<string>;
}
