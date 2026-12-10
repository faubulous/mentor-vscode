/**
 * What the user changed in an object list editor, so that the owner of the list can carry it out
 * as one change rather than compare the old and the new items.
 */
export type ObjectListChange =
	/**
	 * A value of an item was changed.
	 */
	| { kind: 'edit'; index: number; key: string; value: string }
	/**
	 * An item was added at the end of the list.
	 */
	| { kind: 'add'; item: Record<string, string> }
	/**
	 * An item was removed.
	 */
	| { kind: 'remove'; index: number }
	/**
	 * An item was dragged to another place: `to` is its place in the reordered list.
	 */
	| { kind: 'move'; from: number; to: number };
