import { DragHandle } from '../state/drag-handle';
import { useFormEditorContext } from '../state/form-editor-context';
import { HighlightedText } from './highlighted-text';

/**
 * Properties of the {@link ResourceCardDefinition} component.
 */
export interface ResourceCardDefinitionProps {
	/**
	 * The description of the resource.
	 */
	description: string;

	/**
	 * Toggles the card, as a click on the definition does, which belongs to the item of the card.
	 */
	onToggle?: () => void;

	/**
	 * What makes the definition a handle the card is dragged by, as its title bar is; absent where
	 * the card cannot be moved.
	 */
	drag?: DragHandle;
}

/**
 * The description of a resource as plain text under the title bar of its collapsed card, with the
 * matches of the filter marked. It belongs to the item of the card: a click on it toggles the card,
 * and the card is dragged by it as by its title bar.
 * @param props The description, and what toggles and drags the card.
 * @returns The description.
 */
export function ResourceCardDefinition({ description, onToggle, drag }: ResourceCardDefinitionProps): React.JSX.Element {
	const { filterText } = useFormEditorContext();

	return (
		<div className="resource-card-definition" onClick={onToggle} draggable={drag !== undefined} onDragStart={drag?.onDragStart} onDragEnd={drag?.onDragEnd}>
			<HighlightedText text={description} query={filterText} />
		</div>
	);
}
