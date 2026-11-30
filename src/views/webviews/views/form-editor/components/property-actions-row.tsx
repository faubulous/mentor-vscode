import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { PlusIcon } from './plus-icon';

/**
 * Properties of the {@link PropertyActionsRow} component.
 */
export interface PropertyActionsRowProps {
	/**
	 * Adds a row for a new property at the end of the card.
	 */
	onAddProperty: () => void;
}

/**
 * The row of the actions on the properties of a card, which ends an expanded card that can be
 * written: Add property, as a button across the body with a plus in the gutter, its label where
 * the predicates start, and the key that does the same at the right, shown while the focus is in
 * the card or the pointer on the row. It reads as available but stays quieter than the values, and
 * it is a Tab stop.
 * @param props What the actions do.
 * @returns The row.
 */
export function PropertyActionsRow({ onAddProperty }: PropertyActionsRowProps): React.JSX.Element {
	return (
		<button type="button" className="property-actions-row" onClick={onAddProperty}>
			<span className="property-actions-icon">
				<PlusIcon />
			</span>
			<span className="property-actions-label">Add property</span>
			<span className="property-actions-key" aria-hidden="true">{FormEditorCommandShortcuts.insertPropertyBelow.label}</span>
		</button>
	);
}
