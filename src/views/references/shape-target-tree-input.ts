import * as vscode from 'vscode';
import { ShapeTargetFile } from '@src/services/validation/shape-target-file';
import { SymbolTreeInput, SymbolTreeModel } from './symbol-tree';
import { ShapeTargetTreeElement } from './shape-target-tree-element';
import { ShapeTargetTreeProvider } from './shape-target-tree-provider';

/**
 * A References view input that lists the focus nodes a shape validates.
 */
export class ShapeTargetTreeInput implements SymbolTreeInput<ShapeTargetTreeElement> {
	/**
	 * The value of the `reference-list.source` context key while the targets are shown.
	 */
	readonly contextValue = 'mentorShapeTargets';

	/**
	 * @param title The title of the view, naming the shape.
	 * @param location The position of the shape in its shape document.
	 * @param _getTargetFiles Gets the documents with the focus nodes of the shape.
	 */
	constructor(
		readonly title: string,
		readonly location: vscode.Location,
		private readonly _getTargetFiles: () => Promise<ShapeTargetFile[]>
	) { }

	/**
	 * Describes the number of focus nodes and documents, e.g. "42 resources in 3 files".
	 * @param files The documents with their focus nodes.
	 */
	static describeCount(files: ShapeTargetFile[]): string {
		const resourceCount = files.reduce((sum, file) => sum + file.targets.length, 0);
		const resources = `${resourceCount} ${resourceCount === 1 ? 'resource' : 'resources'}`;

		return `${resources} in ${files.length} ${files.length === 1 ? 'file' : 'files'}`;
	}

	/**
	 * Resolves the targets to the tree of their documents, with a count message.
	 */
	async resolve(): Promise<SymbolTreeModel<ShapeTargetTreeElement>> {
		const files = await this._getTargetFiles();
		const provider = new ShapeTargetTreeProvider(files);

		return {
			message: files.length === 0 ? 'No targets.' : ShapeTargetTreeInput.describeCount(files),
			provider,
			navigation: provider,
		};
	}

	/**
	 * Creates the same search from another location, for running it again.
	 * @param location The location to search from.
	 */
	with(location: vscode.Location): ShapeTargetTreeInput {
		return new ShapeTargetTreeInput(this.title, location, this._getTargetFiles);
	}
}
