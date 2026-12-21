import * as vscode from 'vscode';

/**
 * The API of VS Code's built-in References view (`vscode.references-view`), as
 * published in its `references-view.d.ts`. Only the members Mentor uses are declared.
 */
export interface SymbolTree {
	/**
	 * Shows an input in the References view and reveals the view.
	 * @param input The input to show.
	 */
	setInput(input: SymbolTreeInput<unknown>): void;
}

/**
 * An input of the References view: a titled search that resolves to a tree.
 */
export interface SymbolTreeInput<T> {
	/**
	 * The value of the `reference-list.source` context key while the input is shown.
	 */
	readonly contextValue: string;

	/**
	 * The title of the view while the input is shown.
	 */
	readonly title: string;

	/**
	 * The location the search started from.
	 */
	readonly location: vscode.Location;

	/**
	 * Resolves the input to the tree it shows.
	 */
	resolve(): vscode.ProviderResult<SymbolTreeModel<T>>;

	/**
	 * Creates the same search for another location, used when the search is run again.
	 * @param location The location to search from.
	 */
	with(location: vscode.Location): SymbolTreeInput<T>;
}

/**
 * The tree a References view input resolves to.
 */
export interface SymbolTreeModel<T> {
	/**
	 * A message shown above the tree, e.g. a result count.
	 */
	readonly message: string | undefined;

	/**
	 * The tree data.
	 */
	readonly provider: vscode.TreeDataProvider<T>;

	/**
	 * Moves between the items with the view's next and previous commands.
	 */
	readonly navigation?: SymbolItemNavigation<T>;
}

/**
 * Moves between the items of a References view tree.
 */
export interface SymbolItemNavigation<T> {
	/**
	 * Gets the item nearest to a position.
	 */
	nearest(uri: vscode.Uri, position: vscode.Position): T | undefined;

	/**
	 * Gets the item after an item.
	 */
	next(from: T): T;

	/**
	 * Gets the item before an item.
	 */
	previous(from: T): T;

	/**
	 * Gets the location of an item.
	 */
	location(item: T): vscode.Location | undefined;
}
