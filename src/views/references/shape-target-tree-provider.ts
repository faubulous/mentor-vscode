import * as vscode from 'vscode';
import { ShapeTarget } from '@src/services/validation/shape-target';
import { ShapeTargetFile } from '@src/services/validation/shape-target-file';
import { SymbolItemNavigation } from './symbol-tree';
import { ShapeTargetTreeElement } from './shape-target-tree-element';

/**
 * The tree of the focus nodes a shape validates, grouped by document, as shown in the
 * References view.
 */
export class ShapeTargetTreeProvider implements vscode.TreeDataProvider<ShapeTargetTreeElement>, SymbolItemNavigation<ShapeTargetTreeElement> {
	/**
	 * The focus nodes of all documents, in tree order.
	 */
	private readonly _targets: ShapeTarget[];

	/**
	 * The document of each focus node.
	 */
	private readonly _fileByTarget = new Map<ShapeTarget, ShapeTargetFile>();

	/**
	 * @param _files The documents with their focus nodes.
	 */
	constructor(private readonly _files: ShapeTargetFile[]) {
		for (const file of _files) {
			for (const target of file.targets) {
				this._fileByTarget.set(target, file);
			}
		}

		this._targets = _files.flatMap(file => file.targets);
	}

	/**
	 * Creates the tree item of a document or a focus node; a focus node opens at its position.
	 */
	getTreeItem(element: ShapeTargetTreeElement): vscode.TreeItem {
		if (this._isFile(element)) {
			return this._getFileItem(element);
		}

		const item = new vscode.TreeItem(element.label, vscode.TreeItemCollapsibleState.None);

		item.description = `line ${element.location.range.start.line + 1}`;
		item.command = {
			command: 'vscode.open',
			title: 'Open',
			arguments: [element.location.uri, { selection: element.location.range }],
		};

		return item;
	}

	/**
	 * Gets the documents at the root, and the focus nodes of a document.
	 */
	getChildren(element?: ShapeTargetTreeElement): ShapeTargetTreeElement[] {
		if (!element) {
			return this._files;
		}

		return this._isFile(element) ? element.targets : [];
	}

	/**
	 * Gets the document of a focus node.
	 */
	getParent(element: ShapeTargetTreeElement): ShapeTargetTreeElement | undefined {
		return this._isFile(element) ? undefined : this._fileByTarget.get(element);
	}

	/**
	 * Gets the last focus node at or before a position in a document, else its first focus node.
	 */
	nearest(uri: vscode.Uri, position: vscode.Position): ShapeTargetTreeElement | undefined {
		const targets = this._targets.filter(target => target.location.uri.toString() === uri.toString());
		const before = targets.filter(target => target.location.range.start.isBeforeOrEqual(position));

		return before[before.length - 1] ?? targets[0];
	}

	/**
	 * Gets the focus node after an element, wrapping around.
	 */
	next(from: ShapeTargetTreeElement): ShapeTargetTreeElement {
		return this._move(from, 1);
	}

	/**
	 * Gets the focus node before an element, wrapping around.
	 */
	previous(from: ShapeTargetTreeElement): ShapeTargetTreeElement {
		return this._move(from, -1);
	}

	/**
	 * Gets the position of a focus node, or the start of a document.
	 */
	location(item: ShapeTargetTreeElement): vscode.Location | undefined {
		return this._isFile(item) ? new vscode.Location(item.uri, new vscode.Position(0, 0)) : item.location;
	}

	/**
	 * Whether an element is a document rather than a focus node.
	 */
	private _isFile(element: ShapeTargetTreeElement): element is ShapeTargetFile {
		return 'targets' in element;
	}

	/**
	 * Creates the tree item of a document, with its number of focus nodes and a note
	 * when automatic validation skips it.
	 * @param file The document.
	 */
	private _getFileItem(file: ShapeTargetFile): vscode.TreeItem {
		const item = new vscode.TreeItem(file.uri, vscode.TreeItemCollapsibleState.Expanded);
		const count = `${file.targets.length} ${file.targets.length === 1 ? 'target' : 'targets'}`;

		item.description = file.exceedsMaxGraphSize ? `${count}, skipped: too large` : count;

		if (file.exceedsMaxGraphSize) {
			item.tooltip = 'Automatic validation skips this file because its data graph exceeds mentor.shacl.maxGraphSize. Explicit validation commands validate it.';
		}

		return item;
	}

	/**
	 * Moves from an element to the focus node before or after it, wrapping around.
	 * @param from The element to move from; a document moves from its first focus node.
	 * @param step `1` for the next focus node, `-1` for the previous one.
	 */
	private _move(from: ShapeTargetTreeElement, step: 1 | -1): ShapeTargetTreeElement {
		const target = this._isFile(from) ? from.targets[0] : from;
		const index = this._targets.indexOf(target);

		if (index < 0) {
			return from;
		}

		return this._targets[(index + step + this._targets.length) % this._targets.length];
	}
}
