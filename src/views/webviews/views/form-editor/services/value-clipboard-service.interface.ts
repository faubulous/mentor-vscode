import { StatementValue } from '@src/services/editing/statement-value';

/**
 * Puts the values of the boxes of the form on the clipboard and reads pasted text as values, in the
 * syntax of the document: the values are written as an object list in Turtle. The form editor
 * implements it over the webview message channel, as only the host knows how the document writes
 * its values.
 */
export interface IValueClipboardService {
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
}
