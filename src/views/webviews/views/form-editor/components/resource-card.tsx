import { BlankNode, NamedNode } from '@rdfjs/types';
import { useState } from 'react';
import { termToString } from 'rdf-string';
import { ResourceCardHeaderData } from '../form-editor-model';
import { DragHandle } from '../state/drag-handle';
import { useResourceCard } from '../hooks/use-resource-card';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { ResourceCardBody } from './resource-card-body';
import { ResourceCardDefinition } from './resource-card-definition';
import { ResourceCardFooter } from './resource-card-footer';
import { ContextMenuActions } from '../state/context-menu-target';
import { ResourceCardTitleBar } from './resource-card-title-bar';
import { useFormEditorContext } from '../state/form-editor-context';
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
	 * What makes the title bar the handle the card is dragged by; absent where the card cannot be
	 * moved.
	 */
	titleBarDrag?: DragHandle;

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
 * its end, its last field, as Ctrl+↑ goes there from the card after; at its label, into the value
 * of the row the card is titled by, as a click on the title of the header goes there in the
 * metadata, else at its start. A collapsed card takes it at its chevron.
 */
export type CardFocusPlace = 'start' | 'chevron' | 'end' | 'label';

/**
 * What a card does with its place among the blocks of the form: the commands of its menu that insert
 * beside it and move it, and the comment its key inserts above it.
 */
export interface ResourceCardPlaceActions extends Pick<ContextMenuActions, 'insertAbove' | 'insertBelow' | 'moveUp' | 'moveDown'> {
	/**
	 * Insert a comment above the card, as Ctrl+/ does.
	 */
	onComment?: () => void;
}

/**
 * One resource of the document as a card of the list, led by its header, which stays in view while
 * the card scrolls, and holds the row of the types while the card is expanded; the footer of an
 * expanded card holds its IRI and stays in view at the bottom while the card scrolls. Collapsed, the header shows the
 * types of the resource as pills and its label after them, and the description of the resource
 * follows under it as text; a click anywhere on the two expands the card, and the card is dragged
 * by either. In the one-line view of the form the card is the one line of its header, the
 * description muted after the label. Expanded, the card is its
 * statements: the row of its types in the header, then the others in the order the document writes
 * them, the label among them in the size of a title, ended by the property actions row and the
 * footer. The header asks
 * the nested cards of the card to collapse or expand all at once. A right-click on the card
 * opens its ⋮ menu, unless a row or a nested card under the pointer opens its own.
 * @param props The resource and its state.
 * @returns The card.
 */
export function ResourceCard(props: ResourceCardProps): React.JSX.Element {
	const { cardHeader, dataService, expanded, placeActions, titleBarDrag } = props;
	const { oneLine = false } = useFormEditorContext();
	const { cardRef, cardBody, stale, revealed, draft, cardEvents, toggle, showsStatements, nestedCollapse, nestedActions, menu } = useResourceCard(props);
	const showsOneLine = oneLine && !expanded;
	const [typeRowSlot, setTypeRowSlot] = useState<HTMLElement | null>(null);

	return (
		<article ref={cardRef} aria-label={draft ? 'New resource' : undefined} onContextMenu={menu.openOnContextMenu} {...cardEvents} className={`resource-card${expanded ? ' is-expanded' : ''}${showsOneLine ? ' is-one-line' : ''}${revealed ? ' is-revealed' : ''}${draft ? ' is-draft' : ''}`} data-resource-id={termToString(cardHeader.subject)}>
			<ResourceCardTitleBar cardHeader={cardHeader} expanded={expanded} onToggle={toggle} actions={draft ? {} : { ...placeActions, ...nestedActions }} menu={menu} drafted={draft !== undefined} labelled description={showsOneLine ? cardHeader.description : undefined} drag={draft ? undefined : titleBarDrag} typeRowSlotRef={setTypeRowSlot} />
			{!expanded && !oneLine && cardHeader.description && <ResourceCardDefinition description={cardHeader.description} onToggle={() => _toggleFromItem(cardRef.current, toggle)} drag={draft ? undefined : titleBarDrag} />}
			{showsStatements && <ResourceCardBody subject={cardHeader.subject} cardBody={cardBody} stale={stale} dataService={dataService} expanded={expanded} nestedCollapse={nestedCollapse} draft={draft} typeRowSlot={expanded ? typeRowSlot : undefined} />}
			{expanded && <ResourceCardFooter cardHeader={cardHeader} drafted={draft !== undefined} />}
		</article>
	);
}

/**
 * Toggle a collapsed card from a part of its item other than its title bar, which puts the focus on
 * the chevron, as a click on the title bar does.
 * @param card The element of the card.
 * @param toggle Toggles the card.
 */
function _toggleFromItem(card: HTMLElement | null, toggle: () => void): void {
	card?.querySelector<HTMLElement>(':scope > .resource-card-title-bar .resource-card-chevron')?.focus();
	toggle();
}
