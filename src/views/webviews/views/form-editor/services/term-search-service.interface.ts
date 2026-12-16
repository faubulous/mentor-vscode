import { BlankNode, NamedNode } from '@rdfjs/types';
import { PlaceholderRowData, PredicateRangeData, ResourceOptionData, TermSearchStatement, TermSearchTargetType } from '../form-editor-model';

/**
 * Searches the terms the pickers of the form editor offer, and tells the languages they offer and
 * what values a predicate takes. The form editor implements it over the
 * webview message channel; another host can answer from anywhere else, and one that offers no
 * terms besides those of the document provides none.
 */
export interface ITermSearchService {
	/**
	 * Search the terms of a type for typed text.
	 * @param targetType The type of terms.
	 * @param text The typed text.
	 * @param limit How many terms are returned at most.
	 * @param statement The statement the terms are picked for, whose fitting terms come first.
	 * @param manchester Whether the terms are named in the Manchester syntax as well, as the text
	 * of a class expression inserts them.
	 * @returns The matching terms, best first.
	 */
	search(targetType: TermSearchTargetType, text: string, limit: number, statement?: TermSearchStatement, manchester?: boolean): Promise<ResourceOptionData[]>;

	/**
	 * Tell the languages the workspace tags its literals with.
	 * @param statement The statement of the literal, whose predicate ranks the languages the schema
	 * allows and the document uses with it first.
	 * @returns The language tags, the most likely first.
	 */
	getWorkspaceLanguages(statement?: TermSearchStatement): Promise<string[]>;

	/**
	 * Tell what values a predicate takes for a resource, as the ranges and shapes of the workspace say.
	 * @param subject The resource.
	 * @param predicate The IRI of the predicate.
	 * @returns The range, or `undefined` where nothing tells it.
	 */
	getPredicateRange(subject: NamedNode | BlankNode, predicate: string): Promise<PredicateRangeData | undefined>;

	/**
	 * Tell which properties the card of a resource created in the form offers as placeholder rows.
	 * @param subject The resource.
	 * @returns The rows, in the order they are shown.
	 */
	getPlaceholderRows(subject: NamedNode | BlankNode): Promise<PlaceholderRowData[]>;
}
