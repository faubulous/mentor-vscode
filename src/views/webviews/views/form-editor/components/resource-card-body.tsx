import { BlankNode, NamedNode } from '@rdfjs/types';
import { ResourceCardBodyData } from '../form-editor-model';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { NestedCardsCollapse, NestedCardsCollapseContext } from '../state/nested-cards-collapse-context';
import { ResourceCardDraft, ResourceCardDraftContext } from '../state/resource-card-draft-context';
import { TypeRowSlotContext } from '../state/type-row-slot-context';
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
	 * Whether the nested cards were last asked to collapse or expand.
	 */
	nestedCollapse: NestedCardsCollapse;

	/**
	 * The draft the rows belong to, while the document does not describe the resource yet.
	 */
	draft?: ResourceCardDraft;

	/**
	 * The place in the title bar that the row of the types is drawn in while the card is expanded:
	 * `null` until the title bar is drawn; absent where the row leads the statements.
	 */
	typeRowSlot?: HTMLElement | null;
}

/**
 * The statements of a card as its rows, with the state of the nested cards the rows take from the
 * card, or a note while they are loading.
 * @param props The statements and the state of the card.
 * @returns The body of the card.
 */
export function ResourceCardBody({ subject, cardBody, stale, dataService, expanded, nestedCollapse, draft, typeRowSlot }: ResourceCardBodyProps): React.JSX.Element {
	return (
		<NestedCardsCollapseContext.Provider value={nestedCollapse}>
			<ResourceCardDraftContext.Provider value={draft}>
				<TypeRowSlotContext.Provider value={typeRowSlot}>
					<div className="resource-card-body" hidden={!expanded}>
						{cardBody
							? <StatementList cardBody={cardBody} stale={stale} dataService={dataService} depth={0} visited={[subject]} />
							: <div className="resource-form-loading">Loading…</div>}
					</div>
				</TypeRowSlotContext.Provider>
			</ResourceCardDraftContext.Provider>
		</NestedCardsCollapseContext.Provider>
	);
}
