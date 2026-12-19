import * as vscode from 'vscode';
import { ShapeTarget } from './shape-target';

/**
 * The focus nodes a shape validates in one document of its authoring profiles.
 */
export interface ShapeTargetFile {
	/**
	 * The document.
	 */
	uri: vscode.Uri;

	/**
	 * The focus nodes, in document order.
	 */
	targets: ShapeTarget[];

	/**
	 * Whether automatic validation skips the document because its data graph
	 * exceeds `mentor.shacl.maxGraphSize`.
	 */
	exceedsMaxGraphSize: boolean;
}
