import { MouseEvent } from 'react';

/**
 * Properties of the {@link RowRemoveButton} component.
 */
export interface RowRemoveButtonProps {
	/**
	 * Remove the property of the row with all its values.
	 */
	onRemove: () => void;
}

/**
 * The button at the end of a row that removes its property with all its values, as one edit that
 * can be undone, shown while the pointer or the focus is in the row. It follows the values in the
 * order of Tab.
 * @param props What removes the property.
 * @returns The button.
 */
export function RowRemoveButton({ onRemove }: RowRemoveButtonProps): React.JSX.Element {
	// The click is the button's own, so the row does not put the focus into its values after it.
	const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
		event.stopPropagation();
		onRemove();
	};

	return (
		<button type="button" className="icon-button row-remove" aria-label="Remove property" title="Remove property" onClick={handleClick}>
			<vscode-icon name="close" size={16}></vscode-icon>
		</button>
	);
}
