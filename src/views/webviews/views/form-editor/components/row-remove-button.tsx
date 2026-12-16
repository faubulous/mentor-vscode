import { MouseEvent } from 'react';

/**
 * Properties of the {@link RowRemoveButton} component.
 */
export interface RowRemoveButtonProps {
	/**
	 * Remove the property of the row with all its values.
	 */
	onRemove: () => void;

	/**
	 * The name of the button, which tells what it removes.
	 */
	label?: string;
}

/**
 * The button at the end of a row that removes its property with all its values, as one edit that
 * can be undone, shown while the pointer or the focus is in the row. It follows the values in the
 * order of Tab. A placeholder row names it after dismissing the row.
 * @param props What removes the property.
 * @returns The button.
 */
export function RowRemoveButton({ onRemove, label = 'Remove property' }: RowRemoveButtonProps): React.JSX.Element {
	// The click is the button's own, so the row does not put the focus into its values after it.
	const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
		event.stopPropagation();
		onRemove();
	};

	return (
		<button type="button" className="icon-button row-remove" aria-label={label} title={label} onClick={handleClick}>
			<vscode-icon name="close" size={16}></vscode-icon>
		</button>
	);
}
