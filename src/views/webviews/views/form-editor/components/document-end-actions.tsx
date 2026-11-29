import { PlusIcon } from './plus-icon';

/**
 * Properties of the {@link DocumentEndActions} component.
 */
export interface DocumentEndActionsProps {
	/**
	 * Adds a resource at the end of the document.
	 */
	onAddResource: () => void;

	/**
	 * Adds a comment at the end of the document.
	 */
	onAddComment: () => void;
}

/**
 * The buttons after the last card, in the style of the Add property row: Add resource and Add
 * comment, side by side, each as wide as its text, wrapping where the form is narrow.
 * @param props What the buttons do.
 * @returns The buttons.
 */
export function DocumentEndActions({ onAddResource, onAddComment }: DocumentEndActionsProps): React.JSX.Element {
	return (
		<div className="document-end-actions">
			<button type="button" className="document-end-action" onClick={onAddResource}>
				<PlusIcon />
				Add resource
			</button>
			<button type="button" className="document-end-action" onClick={onAddComment}>
				<PlusIcon />
				Add comment
			</button>
		</div>
	);
}
