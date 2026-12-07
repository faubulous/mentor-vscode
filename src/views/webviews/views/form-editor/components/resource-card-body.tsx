import { BlankNode, NamedNode } from '@rdfjs/types';
import { ResourceCardBodyData } from '../form-editor-model';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { NestedCardsCollapse, NestedCardsCollapseContext } from '../state/nested-cards-collapse-context';
import { PinnedProperties, PinnedPropertiesContext } from '../state/pinned-properties-context';
import { ResourceCardDraft, ResourceCardDraftContext } from '../state/resource-card-draft-context';
import { StatementList } from './statement-list';

/**
 * Properties of the {@link ResourceCardBody} component.
 */
export interface ResourceCardBodyProps {
	/**
	 * The resource.
	 */
	subject: NamedNode | BlankNode;

	/**
	 * The statements of the resource, once they are loaded.
	 */
	cardBody?: ResourceCardBodyData;

	/**
	 * Whether the statements belong to an earlier version of the document.
	 */
	stale: boolean;

	/**
	 * Supplies the statements of the resource and of the blank nodes it shows.
	 */
	dataService: IResourceDataService;

	/**
	 * Whether the card is expanded; a collapsed card keeps its statements mounted, hidden, while
	 * their writes are not done.
	 */
	expanded: boolean;

	/**
	 * The properties pinned for the resource and what pins them, which the rows offer.
	 */
	pins: PinnedProperties;

	/**
	 * Whether the nested cards were last asked to collapse or expand.
	 */
	nestedCollapse: NestedCardsCollapse;

	/**
	 * Whether the row of the label the card is titled by shows the label in the size of a title.
	 */
	titlesLabel?: boolean;

	/**
	 * The draft the rows belong to, while the document does not describe the resource yet.
	 */
	draft?: ResourceCardDraft;
}

/**
 * The statements of a card as its rows, with the pins and the state of the nested cards the rows
 * take from the card, or a note while they are loading.
 * @param props The statements and the state of the card.
 * @returns The body of the card.
 */
export function ResourceCardBody({ subject, cardBody, stale, dataService, expanded, pins, nestedCollapse, titlesLabel, draft }: ResourceCardBodyProps): React.JSX.Element {
	return (
		<PinnedPropertiesContext.Provider value={pins}>
			<NestedCardsCollapseContext.Provider value={nestedCollapse}>
				<ResourceCardDraftContext.Provider value={draft}>
					<div className="resource-card-body" hidden={!expanded}>
						{cardBody
							? <StatementList cardBody={cardBody} stale={stale} dataService={dataService} depth={0} visited={[subject]} titlesLabel={titlesLabel} />
							: <div className="resource-form-loading">Loading…</div>}
					</div>
				</ResourceCardDraftContext.Provider>
			</NestedCardsCollapseContext.Provider>
		</PinnedPropertiesContext.Provider>
	);
}
