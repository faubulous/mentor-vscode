import type { Quad_Subject } from '@rdfjs/types';
import { Range } from 'vscode-languageserver-types';

/**
 * A node shape or property shape described in a shape document.
 */
export interface DocumentShape {
	/**
	 * The shape.
	 */
	term: Quad_Subject;

	/**
	 * Whether the shape is a property shape rather than a node shape.
	 */
	isPropertyShape: boolean;

	/**
	 * The label of the shape: its resource label, or for an anonymous property shape
	 * its path, as in `[ sh:path name ]`.
	 */
	label: string;

	/**
	 * The subject positions of the shape in the document.
	 */
	ranges: Range[];
}
