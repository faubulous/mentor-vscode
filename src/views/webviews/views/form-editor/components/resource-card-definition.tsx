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
}

/**
 * The description of a resource as plain text under the title bar of its collapsed card, with the
 * matches of the filter marked.
 * @param props The description.
 * @returns The description.
 */
export function ResourceCardDefinition({ description }: ResourceCardDefinitionProps): React.JSX.Element {
	const { filterText } = useFormEditorContext();

	return (
		<div className="resource-card-definition">
			<HighlightedText text={description} query={filterText} />
		</div>
	);
}
