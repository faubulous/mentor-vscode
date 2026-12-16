/**
 * A row the card of a new resource offers for a property that resources of its types commonly
 * have: the predicate is filled in, and nothing is written until a value is typed.
 */
export interface PlaceholderRowData {
	/**
	 * The IRI of the predicate.
	 */
	predicate: string;

	/**
	 * The label of the predicate, as the document sees it.
	 */
	label: string;

	/**
	 * Whether the schema requires the resource to have a value of the predicate.
	 */
	required: boolean;

	/**
	 * What the value is expected to be, shown in its empty field, such as `Text`, the label of the
	 * expected class, or the values to choose from; absent where nothing tells it.
	 */
	hint?: string;

	/**
	 * Whether the value is expected to be a literal or a resource; absent where nothing tells it.
	 */
	valueType?: 'literal' | 'resource';

	/**
	 * The datatype of a literal value, where one is expected.
	 */
	datatype?: string;

	/**
	 * The language tag of a literal value: the first the schema allows, else the one the document
	 * uses most with the predicate.
	 */
	language?: string;

	/**
	 * The language tags the schema allows, as `sh:languageIn` names them; absent where any is.
	 */
	languageIn?: string[];
}
