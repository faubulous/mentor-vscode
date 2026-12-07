import { BlankNode, NamedNode } from '@rdfjs/types';
import { termToString } from 'rdf-string';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useResourceCard } from '../hooks/use-resource-card';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { PinnedPropertiesList } from './pinned-properties-list';
import { ResourceCardBody } from './resource-card-body';
import { ResourceCardFooter } from './resource-card-footer';
import { ResourceCardMenuState } from './resource-card-menu';
import { ResourceCardTitle } from './resource-card-title';
import { ResourceCardTitleBar } from './resource-card-title-bar';
import { ResourceCardDraft } from '../state/resource-card-draft-context';

/**
 * Properties of the {@link ResourceCard} component.
 */
export interface ResourceCardProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * Supplies the statements of the resource once the card is expanded.
	 */
	dataService: IResourceDataService;

	/**
	 * Whether the card is expanded.
	 */
	expanded: boolean;

	/**
	 * Whether writes of the statements of the card are not done yet: the statements stay mounted,
	 * hidden while the card is collapsed, so they receive the data the writes wait for.
	 */
	writing?: boolean;

	/**
	 * Expands the card or collapses it again.
	 */
	onToggle: (resource: NamedNode | BlankNode) => void;

	/**
	 * What the card does with its place among the blocks of the form, which its menu and its keys
	 * offer; an action that is absent cannot be taken there.
	 */
	placeActions?: ResourceCardPlaceActions;

	/**
	 * Where the card is asked to take the focus, as moving between the cards does; nothing is asked
	 * while absent.
	 */
	focusPlace?: CardFocusPlace;

	/**
	 * Called once the card took the focus it was asked to take.
	 */
	onFocusTaken?: () => void;

	/**
	 * The draft the card shows, where the document does not describe the resource yet: the card
	 * shows its type row with the focus, and stays the card of the resource once it is described.
	 */
	draft?: ResourceCardDraft;
}

/**
 * Where a card takes the focus it is asked to take: at its start, into its first value field, as
 * Ctrl+Alt+↑ and Ctrl+Alt+↓ go there; at its chevron, as Ctrl+↓ goes there from the card before; at
 * its end, its last field, as Ctrl+↑ goes there from the card after. A collapsed card takes it at
 * its chevron.
 */
export type CardFocusPlace = 'start' | 'chevron' | 'end';

/**
 * What a card does with its place among the blocks of the form.
 */
export type ResourceCardPlaceActions = Pick<ResourceCardMenuState, 'onInsertResource' | 'onComment' | 'onMoveUp' | 'onMoveDown'>;

/**
 * One resource of the document as a card of the list, led by its header, which stays in view while
 * the card scrolls, and while it is expanded ended by its footer with the IRI, which stays in view at
 * the bottom. Collapsed, the header shows the types of the resource as pills, the header and the
 * label under it in the size of a title expand the card on a click, and the pinned properties of
 * the resource, its description among them by default, follow as fields in the order the document
 * writes them, which open the card at their property. Expanded, the card is its statements: the
 * row of its types first, then the pinned ones, the label among them in the size of a title,
 * whose rows pin their properties, ended by the property actions row and the footer with the IRI. The header asks the nested cards of the card to collapse or
 * expand all at once. A right-click on the card opens its ⋮ menu, unless a row or a nested card
 * under the pointer opens its own.
 * @param props The resource and its state.
 * @returns The card.
 */
export function ResourceCard(props: ResourceCardProps): React.JSX.Element {
	const { cardHeader, dataService, expanded, placeActions } = props;
	const { cardRef, cardBody, stale, revealed, draft, cardEvents, toggle, showsStatements, showsPins, pins, nestedCollapse, toggleNested, menu, addProperty, openAt } = useResourceCard(props);

	return (
		<article ref={cardRef} aria-label={draft ? 'New resource' : undefined} onContextMenu={menu.openOnContextMenu} {...cardEvents} className={`resource-card${expanded ? ' is-expanded' : ''}${revealed ? ' is-revealed' : ''}${draft ? ' is-draft' : ''}`} data-resource-id={termToString(cardHeader.subject)}>
			<ResourceCardTitleBar cardHeader={cardHeader} expanded={expanded} nestedCollapsed={nestedCollapse.collapsed} onToggle={toggle} onToggleNested={toggleNested} actions={draft ? {} : { ...placeActions, onAddProperty: addProperty }} menu={menu} drafted={draft !== undefined} />
			{!expanded && (
				<div className="resource-card-heading" onClick={toggle}>
					<ResourceCardTitle cardHeader={cardHeader} />
				</div>
			)}
			{showsPins && cardBody && <PinnedPropertiesList cardBody={cardBody} pins={pins.pins} onOpen={openAt} />}
			{showsStatements && <ResourceCardBody subject={cardHeader.subject} cardBody={cardBody} stale={stale} dataService={dataService} expanded={expanded} pins={pins} nestedCollapse={nestedCollapse} draft={draft} />}
			{expanded && <ResourceCardFooter cardHeader={cardHeader} />}
		</article>
	);
}
