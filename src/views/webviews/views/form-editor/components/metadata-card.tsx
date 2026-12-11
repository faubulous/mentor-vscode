import { termToString } from 'rdf-string';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useResourceCard } from '../hooks/use-resource-card';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { ResourceCardDraft } from '../state/resource-card-draft-context';
import { ResourceCardBody } from './resource-card-body';

/**
 * Properties of the {@link MetadataCard} component.
 */
export interface MetadataCardProps {
	/**
	 * The resource describing the document, or the draft of it.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * Supplies the statements of the resource.
	 */
	dataService: IResourceDataService;

	/**
	 * The draft the section shows, where no resource describes the document yet: the type row of a
	 * new resource with the focus. The card stays the card of the resource once it is described.
	 */
	draft?: ResourceCardDraft;

	/**
	 * Whether the rows are asked to take the focus at the label of the resource, as a click on the
	 * title of the header asks.
	 */
	focusLabel?: boolean;

	/**
	 * Called once the rows took the focus they were asked to take.
	 */
	onFocusTaken?: () => void;
}

/**
 * The rows of the resource describing the document, as the metadata section of the document
 * settings shows them: the rows of an expanded card, its type first and Add property last, without
 * its frame, its title bar, its guide line or its chevron. They are edited, moved and dragged as
 * the rows of any card, and the header of the form follows them at once. Asked to, they take the
 * focus in the value of the label, once they are loaded.
 * @param props The resource and how its statements are supplied.
 * @returns The rows.
 */
export function MetadataCard({ cardHeader, dataService, draft, focusLabel = false, onFocusTaken }: MetadataCardProps): React.JSX.Element {
	const { cardRef, cardBody, stale, draft: shownDraft, cardEvents, nestedCollapse } = useResourceCard({ cardHeader, dataService, expanded: true, onToggle: _keepExpanded, draft, focusPlace: focusLabel ? 'label' : undefined, onFocusTaken }, { keepsStatements: true });

	return (
		<article ref={cardRef} aria-label={shownDraft ? 'New resource' : 'Metadata'} {...cardEvents} className={`resource-card is-expanded is-metadata${shownDraft ? ' is-draft' : ''}`} data-resource-id={termToString(cardHeader.subject)}>
			<ResourceCardBody subject={cardHeader.subject} cardBody={cardBody} stale={stale} dataService={dataService} expanded nestedCollapse={nestedCollapse} draft={shownDraft} />
		</article>
	);
}

/**
 * The toggle of the metadata, which is always expanded.
 */
function _keepExpanded(): void {
	// The metadata has no collapsed state.
}
