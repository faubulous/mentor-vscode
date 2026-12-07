import { ResourceCardHeaderData } from '../form-editor-model';
import { ResourceIri } from './resource-iri';

/**
 * Properties of the {@link ResourceCardFooter} component.
 */
export interface ResourceCardFooterProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;
}

/**
 * The footer of an expanded card, holding the full IRI of the resource: a field that renames the
 * resource where the document can be written, else text. It stays at the bottom of the view while
 * the card scrolls, so the IRI is in view however long the card is. A blank node shows its
 * identifier, which nothing renames.
 * @param props The resource.
 * @returns The footer.
 */
export function ResourceCardFooter({ cardHeader }: ResourceCardFooterProps): React.JSX.Element {
	return (
		<div className="resource-card-footer">
			<ResourceIri cardHeader={cardHeader} />
		</div>
	);
}
