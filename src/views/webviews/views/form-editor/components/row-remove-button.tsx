/**
 * Properties of the {@link RowRemoveButton} component.
 */
export interface RowRemoveButtonProps {
	/**
	 * The accessible name of the button.
	 */
	label: string;

	/**
	 * The tooltip of the button.
	 */
	title: string;

	/**
	 * Removes what the button stands at the end of.
	 */
	onRemove: () => void;
}

/**
 * The × at the end of a row of a card, or of a comment in a card, which removes it. It is no Tab
 * stop, as the command of removal does the same from the keyboard, and pressing it leaves the focus
 * where it is.
 * @param props The name of the button and what it removes.
 * @returns The button.
 */
export function RowRemoveButton({ label, title, onRemove }: RowRemoveButtonProps): React.JSX.Element {
	return (
		<button
			type="button"
			className="icon-button row-remove"
			tabIndex={-1}
			aria-label={label}
			title={title}
			onMouseDown={event => event.preventDefault()}
			onClick={onRemove}
		>
			<vscode-icon name="close" size={14}></vscode-icon>
		</button>
	);
}
