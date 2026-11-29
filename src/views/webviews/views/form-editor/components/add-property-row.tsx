import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { PlusIcon } from './plus-icon';

/**
 * Properties of the {@link AddPropertyRow} component.
 */
export interface AddPropertyRowProps {
	/**
	 * Adds a row for a new property at the end of the card.
	 */
	onAdd: () => void;
}

/**
 * The last line of an expanded card that can be written: a button across the body with a plus in
 * the gutter, Add property where the predicates start, and the key that does the same at the right,
 * shown while the focus is in the card or the pointer on the row. It reads as available but stays
 * quieter than the values, and it is a Tab stop.
 * @param props What the button does.
 * @returns The button.
 */
export function AddPropertyRow({ onAdd }: AddPropertyRowProps): React.JSX.Element {
	return (
		<button type="button" className="add-property-row" onClick={onAdd}>
			<span className="add-property-icon">
				<PlusIcon />
			</span>
			<span className="add-property-label">Add property</span>
			<span className="add-property-key" aria-hidden="true">{FormEditorCommandShortcuts.insertPropertyBelow.label}</span>
		</button>
	);
}
