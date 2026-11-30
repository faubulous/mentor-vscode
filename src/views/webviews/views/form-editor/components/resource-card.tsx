import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { termToString } from 'rdf-string';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useMenu } from '../hooks/use-menu';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { FormEditorCommand } from '../form-editor-command';
import { useResourceCardBody } from '../hooks/use-resource-card-body';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { NestedCardsCollapse, NestedCardsCollapseContext } from '../state/nested-cards-collapse-context';
import { PinnedProperties, PinnedPropertiesContext } from '../state/pinned-properties-context';
import { useFormEditorContext } from '../state/form-editor-context';
import { HighlightedText } from './highlighted-text';
import { PinnedPropertiesList } from './pinned-properties-list';
import { ResourceCardFooter } from './resource-card-footer';
import { ResourceCardMenuState } from './resource-card-menu';
import { focusCardStart } from './row-focus';
import { ResourceCardTitleBar } from './resource-card-title-bar';
import { StatementList } from './statement-list';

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
	 * Whether the card is the one under the top of the view, which the context bar names.
	 */
	current?: boolean;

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
	 * Whether the card is asked to take the focus at its start, as moving between the cards does:
	 * into its first value field, or to its chevron while it is collapsed.
	 */
	focusRequested?: boolean;

	/**
	 * Called once the card took the focus it was asked to take.
	 */
	onFocusTaken?: () => void;
}

/**
 * What a card does with its place among the blocks of the form.
 */
export type ResourceCardPlaceActions = Pick<ResourceCardMenuState, 'onInsertResource' | 'onComment' | 'onMoveUp' | 'onMoveDown'>;

/**
 * Where the focus goes once a card has collapsed or expanded: to its chevron, or into its first
 * row, which waits for the statements of the card.
 */
type CardFocusRequest = 'chevron' | 'body';

/**
 * One resource of the document as a card of the list, led by its header, which stays in view while
 * the card scrolls, and while it is expanded ended by its footer with the IRI, which stays in view at
 * the bottom. The header shows the types of the resource as pills. Collapsed, the header and the
 * label under it in the size of a title expand the card on a click, and the pinned properties of
 * the resource, its description among them by default, follow as fields in the order the document
 * writes them, which open the card at their property. Expanded, the types in the header are edited
 * in place, and the card is its statements, the pinned ones first, the label among them in the
 * size of a title, whose rows pin their properties, ended by the property actions row and the
 * footer with the IRI. The header asks the nested cards of the card to collapse or
 * expand all at once. A right-click on the card opens its ⋮ menu, unless a row or a nested card
 * under the pointer opens its own.
 * @param props The resource and its state.
 * @returns The card.
 */
export function ResourceCard({ cardHeader, dataService, expanded, writing = false, current, onToggle, placeActions, focusRequested = false, onFocusTaken }: ResourceCardProps): React.JSX.Element {
	const { revealedResource, filterText, readOnly, editing, onSetPin, onRemoveResource } = useFormEditorContext();
	const { cardBody, stale } = useResourceCardBody(dataService, cardHeader.subject);
	const marked = current === true || revealedResource?.equals(cardHeader.subject) === true;
	const toggle = useCallback((): void => onToggle(cardHeader.subject), [onToggle, cardHeader.subject]);
	const showsStatements = expanded || writing;
	const [nestedCollapse, setNestedCollapse] = useState<NestedCardsCollapse>({ collapsed: true, revision: 0 });
	const toggleNested = useCallback((): void => setNestedCollapse(current => ({ collapsed: !current.collapsed, revision: current.revision + 1 })), []);
	const pins = useMemo<PinnedProperties>(() => ({
		pins: cardHeader.pins ?? [],
		onPin: cardHeader.pins && onSetPin ? (predicate, scope) => onSetPin(cardHeader.subject, predicate, scope) : undefined
	}), [cardHeader.pins, cardHeader.subject, onSetPin]);
	const showsPins = !expanded && pins.pins.length > 0;
	const [openedPredicate, setOpenedPredicate] = useState<NamedNode>();
	const cardRef = useRef<HTMLElement>(null);
	const menu = useMenu();
	const [addPending, setAddPending] = useState(false);
	const [focusRequest, setFocusRequest] = useState<CardFocusRequest>();
	const [titleTypes, setTitleTypes] = useState<HTMLElement | null>(null);
	const writable = !readOnly && editing !== undefined;
	// The statements show the types in the header while the card is expanded; before they are
	// there, and while the card is collapsed, the header shows them as the list knows them.
	const typesInBody = expanded && cardBody !== undefined;

	// A card showing its statements, or the pinned ones while collapsed, holds them current,
	// wherever the list is scrolled to.
	useEffect(() => {
		if ((showsStatements || showsPins) && (!cardBody || stale)) {
			dataService.request([cardHeader.subject]);
		}
	}, [showsStatements, showsPins, cardBody, stale, dataService, cardHeader.subject]);

	// A pinned field opens the card at the row of its property, once the rows are there.
	useEffect(() => {
		const row = openedPredicate && expanded && cardBody ? cardRef.current?.querySelector<HTMLElement>(`.resource-card-body [data-predicate="${CSS.escape(openedPredicate.value)}"]`) : undefined;

		if (row) {
			setOpenedPredicate(undefined);
			row.focus();
			row.scrollIntoView({ block: 'nearest' });
		}
	}, [openedPredicate, expanded, cardBody]);

	// A property asked for while the card was collapsed is added once its Add property row is there.
	useEffect(() => {
		const button = addPending && expanded ? cardRef.current?.querySelector<HTMLElement>('.resource-card-body > .statement-list > .property-actions-row') : undefined;

		if (button) {
			setAddPending(false);
			button.click();
		}
	}, [addPending, expanded, cardBody]);

	// A card asked to take the focus takes it at its start.
	useEffect(() => {
		if (focusRequested) {
			setFocusRequest(expanded ? 'body' : 'chevron');
		}
		// Only when it is asked anew.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [focusRequested]);

	// The focus follows a card that collapsed or expanded by a key, once the card is drawn.
	useEffect(() => {
		const card = cardRef.current;

		if (card && focusRequest && _focusAfterToggle(card, focusRequest)) {
			setFocusRequest(undefined);
			onFocusTaken?.();
		}
	}, [focusRequest, expanded, cardBody, onFocusTaken]);

	const addProperty = writable
		? (): void => {
			if (!expanded) {
				onToggle(cardHeader.subject);
			}

			setAddPending(true);
		}
		: undefined;

	const removeResource = !readOnly && onRemoveResource ? (): void => onRemoveResource(cardHeader.subject) : undefined;

	useFormEditorCommand(cardRef, (command: FormEditorCommand, target: Element): boolean => {
		if (command === 'collapseCard' || command === 'expandCard') {
			if (expanded !== (command === 'expandCard')) {
				toggle();
			}

			setFocusRequest(command === 'collapseCard' ? 'chevron' : 'body');

			return true;
		}

		// A row, a nested card and a comment act on what is left by themselves.
		if (target.closest('.statement-line, .comment-field')) {
			return false;
		}

		return _runCardCommand(command, { menu, addProperty, removeResource, placeActions });
	});

	const openAt = useCallback((predicate: NamedNode): void => {
		setOpenedPredicate(predicate);
		onToggle(cardHeader.subject);
	}, [onToggle, cardHeader.subject]);

	return (
		<article ref={cardRef} onContextMenu={menu.openOnContextMenu} className={`resource-card${expanded ? ' is-expanded' : ''}${marked ? ' is-current' : ''}`} data-resource-id={termToString(cardHeader.subject)}>
			<ResourceCardTitleBar cardHeader={cardHeader} expanded={expanded} nestedCollapsed={nestedCollapse.collapsed} onToggle={toggle} onToggleNested={toggleNested} actions={{ ...placeActions, onAddProperty: addProperty }} menu={menu} typesElement={typesInBody ? setTitleTypes : undefined} />
			{!expanded && (
				<div className="resource-card-heading" onClick={toggle}>
					<span className={`resource-card-label${cardHeader.hasLabel ? '' : ' is-unnamed'}`}><HighlightedText text={cardHeader.label} query={filterText} /></span>
				</div>
			)}
			{showsPins && cardBody && <PinnedPropertiesList cardBody={cardBody} pins={pins.pins} onOpen={openAt} />}
			{showsStatements && (
				<PinnedPropertiesContext.Provider value={pins}>
					<NestedCardsCollapseContext.Provider value={nestedCollapse}>
						<div className="resource-card-body" hidden={!expanded}>
							{cardBody
								? <StatementList cardBody={cardBody} stale={stale} dataService={dataService} depth={0} visited={[cardHeader.subject]} titleTypes={typesInBody ? titleTypes : null} />
								: <div className="resource-form-loading">Loading…</div>}
						</div>
					</NestedCardsCollapseContext.Provider>
				</PinnedPropertiesContext.Provider>
			)}
			{expanded && <ResourceCardFooter cardHeader={cardHeader} />}
		</article>
	);
}

/**
 * What a card acts on a command with.
 */
interface CardCommandContext {
	/**
	 * The ⋮ menu of the card.
	 */
	menu: ReturnType<typeof useMenu>;

	/**
	 * Adds a row for a new property at the end of the card, where the card takes one.
	 */
	addProperty?: () => void;

	/**
	 * Removes the resource, where the document can be written.
	 */
	removeResource?: () => void;

	/**
	 * What the card does with its place among the blocks.
	 */
	placeActions?: ResourceCardPlaceActions;
}

/**
 * Act on a command run in a card where no row, nested card or comment took it: in its title bar
 * or its footer. Moves are kept by the card wherever it cannot move.
 * @param command The command.
 * @param context What the card acts with.
 * @returns Whether the card acted on the command.
 */
function _runCardCommand(command: FormEditorCommand, context: CardCommandContext): boolean {
	const { menu, addProperty, removeResource, placeActions } = context;

	switch (command) {
		case 'insertPropertyAbove':
		case 'insertPropertyBelow':
			addProperty?.();
			return addProperty !== undefined;
		case 'insertCommentAbove':
			placeActions?.onComment?.();
			return placeActions?.onComment !== undefined;
		case 'moveUp':
			placeActions?.onMoveUp?.();
			return true;
		case 'moveDown':
			placeActions?.onMoveDown?.();
			return true;
		case 'remove':
			removeResource?.();
			return removeResource !== undefined;
		case 'openMenu':
			menu.openAtButton();
			return true;
		default:
			return false;
	}
}

/**
 * Move the focus of a card that collapsed or expanded: to its chevron, or into the values of its
 * first row that takes it, else to its Add property button.
 * @param card The element of the card.
 * @param request Where the focus goes.
 * @returns Whether the focus is there, or `false` while the statements of the card are not drawn.
 */
function _focusAfterToggle(card: HTMLElement, request: CardFocusRequest): boolean {
	if (request === 'chevron') {
		card.querySelector<HTMLElement>('.resource-card-chevron')?.focus();

		return true;
	}

	return card.classList.contains('is-expanded') && focusCardStart(card);
}
