import { ResourceCardHeaderData } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';
import { HighlightedText } from './highlighted-text';

/**
 * Properties of the {@link ResourceCardTitle} component.
 */
export interface ResourceCardTitleProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;
}

/**
 * The title of a card: the label of its resource in the size of a title, dimmed where the document
 * states no label, with the matches of the filter of the form marked.
 * @param props The resource.
 * @returns The title.
 */
export function ResourceCardTitle({ cardHeader }: ResourceCardTitleProps): React.JSX.Element {
	const { filterText } = useFormEditorContext();

	return <span className={`resource-card-label${cardHeader.hasLabel ? '' : ' is-unnamed'}`}><HighlightedText text={cardHeader.label} query={filterText} /></span>;
}
