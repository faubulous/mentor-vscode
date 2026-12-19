/**
 * The arguments of the command that lists the focus nodes of a shape, as plain
 * values so that they pass through a code lens command unchanged.
 */
export interface ShowShapeTargetsArguments {
	/**
	 * The shape graph of the shape.
	 */
	shapeGraphUri: string;

	/**
	 * Whether the shape is a named node or a blank node.
	 */
	termType: 'NamedNode' | 'BlankNode';

	/**
	 * The IRI or blank node identifier of the shape.
	 */
	value: string;

	/**
	 * The label of the shape, shown in the title of the References view.
	 */
	label: string;

	/**
	 * The URI of the shape document.
	 */
	documentUri: string;

	/**
	 * The zero-based line of the shape in its document.
	 */
	line: number;

	/**
	 * The zero-based character of the shape in its line.
	 */
	character: number;
}
