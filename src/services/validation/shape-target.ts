import * as vscode from 'vscode';
import type { Term } from '@rdfjs/types';

/**
 * A focus node that a shape validates, at its position in a document.
 */
export interface ShapeTarget {
	/**
	 * The focus node.
	 */
	term: Term;

	/**
	 * The label of the focus node, as shown in the references panel.
	 */
	label: string;

	/**
	 * Where the focus node is described in the document: its first subject position,
	 * else its first reference, else the start of the document.
	 */
	location: vscode.Location;
}
