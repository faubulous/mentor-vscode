/**
 * What a row does with its property, which its menu and its keys ask for; an action that is absent
 * cannot be taken there.
 */
export interface RowActions {
	/**
	 * Insert a row for a new property above the row, or below it.
	 * @param placement Where the new row goes.
	 */
	onInsert?: (placement: 'above' | 'below') => void;

	/**
	 * Open the comment above the property, empty where it has none.
	 */
	onComment?: () => void;

	/**
	 * Put the focus into the field of the predicate.
	 */
	onRename?: () => void;

	/**
	 * Move the row one place up.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the row one place down.
	 */
	onMoveDown?: () => void;

	/**
	 * Remove the row: the property with all its values.
	 */
	onRemove?: () => void;
}
