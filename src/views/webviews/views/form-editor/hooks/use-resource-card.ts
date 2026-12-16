import { Dispatch, RefObject, SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CardFocusPlace, ResourceCardPlaceActions, ResourceCardProps } from '../components/resource-card';
import { focusCardEdge } from '../components/focus-stops';
import { focusCardStart, getRowsOf } from '../components/row-focus';
import { FormEditorCommand } from '../form-editor-command';
import { ResourceCardBodyData } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';
import { NestedCardsCollapse, holdsNestedCard } from '../state/nested-cards-collapse-context';
import { useFormEditorCommand } from './use-form-editor-command';
import { ContextMenuActions } from '../state/context-menu-target';
import { MenuControl, useMenu } from './use-menu';
import { useResourceCardBody } from './use-resource-card-body';
import { useResourceCardDraftState } from './use-resource-card-draft';
import { ResourceCardDraft } from '../state/resource-card-draft-context';
import { getTypeRowSlotOf } from '../state/type-row-slot-context';

/**
 * The chevron of a card of the list.
 */
const CHEVRON_SELECTOR = ':scope > .resource-card-title-bar .resource-card-chevron';

/**
 * The list of the statements of a card of the list.
 */
const LIST_SELECTOR = ':scope > .resource-card-body > .statement-list';

/**
 * The row of a card that holds the label the card is titled by.
 */
const LABEL_ROW_SELECTOR = ':scope > .resource-card-body > .statement-list > .statement-line.is-card-label';

/**
 * Where the focus goes once a card has collapsed or expanded: to its chevron, into its first row,
 * to the type of the card, to its last field, or into the value of the row it is titled by; all but
 * the chevron wait for the statements of the card.
 */
type CardFocusRequest = 'chevron' | 'body' | 'type' | 'end' | 'label';

/**
 * What a card of a resource is drawn with and acts by, however it is drawn: as a card of the list,
 * or as the header of the form.
 */
export interface ResourceCardControl {
	/**
	 * The element of the card, which its commands and its focus moves act in.
	 */
	cardRef: RefObject<HTMLElement | null>;

	/**
	 * The statements of the resource, once they are loaded.
	 */
	cardBody?: ResourceCardBodyData;

	/**
	 * Whether the statements belong to an earlier version of the document.
	 */
	stale: boolean;

	/**
	 * Whether the definition tree revealed the resource, which marks the card.
	 */
	revealed: boolean;

	/**
	 * The draft the card shows, while the document does not describe its resource yet.
	 */
	draft?: ResourceCardDraft;

	/**
	 * The handlers the element of the card takes: those that give up a draft.
	 */
	cardEvents: Pick<ReturnType<typeof useResourceCardDraftState>, 'onBlur' | 'onKeyDown'>;

	/**
	 * Expands the card or collapses it again.
	 */
	toggle: () => void;

	/**
	 * Whether the statements are drawn: while the card is expanded, or while writes of them are not done.
	 */
	showsStatements: boolean;

	/**
	 * Whether the nested cards were last asked to collapse or expand.
	 */
	nestedCollapse: NestedCardsCollapse;

	/**
	 * What the menu of the card offers for its nested cards: to expand or collapse them all, where
	 * the expanded card holds any.
	 */
	nestedActions: Pick<ContextMenuActions, 'expandAll' | 'collapseAll'>;

	/**
	 * The ⋮ menu of the card.
	 */
	menu: MenuControl;

	/**
	 * Expands the card and puts the focus into its Add property row, where the card can be written.
	 */
	addProperty?: () => void;
}

/**
 * How a card of a resource loads its statements.
 */
export interface ResourceCardOptions {
	/**
	 * Whether the card holds its statements current however it is shown, as the metadata of the
	 * document settings does; a card of the list loads them only while it shows them.
	 */
	keepsStatements?: boolean;
}

/**
 * The state and the behaviour of the card of a resource: its statements, loaded while they are
 * shown; its menu and the commands it takes where no row, nested card or comment takes them; the
 * focus it takes as it collapses or expands, or where it is asked to take it.
 * @param props The resource and the state of its card.
 * @param options How the card loads its statements.
 * @returns What the card is drawn with.
 */
export function useResourceCard(props: ResourceCardProps, { keepsStatements = false }: ResourceCardOptions = {}): ResourceCardControl {

	const { cardHeader, dataService, expanded, writing = false, onToggle, placeActions, focusPlace, onFocusTaken } = props;
	const { revealedResource, readOnly, editing, onRemoveResource } = useFormEditorContext();
	const { cardBody, stale, draft, onBlur, onKeyDown } = useResourceCardDraftState(cardHeader.subject, useResourceCardBody(dataService, cardHeader.subject), props.draft);
	const revealed = revealedResource?.equals(cardHeader.subject) === true;
	const toggle = useCallback((): void => onToggle(cardHeader.subject), [onToggle, cardHeader.subject]);
	const showsStatements = expanded || writing;
	const [nestedCollapse, setNestedCollapse] = useState<NestedCardsCollapse>({ collapsed: true, revision: 0 });
	const nestedActions = useMemo(() => _nestedActionsOf(expanded ? cardBody : undefined, setNestedCollapse), [expanded, cardBody]);
	const cardRef = useRef<HTMLElement>(null);
	const menu = useMenu();
	const [addPending, setAddPending] = useState(false);
	const [focusRequest, setFocusRequest] = useState<CardFocusRequest>();
	const writable = !readOnly && editing !== undefined;

	// A card showing its statements holds them current, wherever the list is scrolled to.
	useEffect(() => {
		if (!draft && (showsStatements || keepsStatements) && (!cardBody || stale)) {
			dataService.request([cardHeader.subject]);
		}
	}, [draft, showsStatements, keepsStatements, cardBody, stale, dataService, cardHeader.subject]);

	// A collapsed card no longer offers the placeholder rows of a resource the form created.
	useEffect(() => {
		if (!expanded) {
			editing?.createdResources.forget(cardHeader.subject);
		}
	}, [expanded, editing, cardHeader.subject]);

	// A draft takes the focus into its type field as it appears expanded, or as its chevron expands it.
	useEffect(() => {
		if (draft && expanded) {
			setFocusRequest('body');
		}
		// Only as the card appears or is expanded.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [expanded]);

	// Add property puts the focus into the Add property row, once it is there in a card that was collapsed.
	useEffect(() => {
		const field = addPending && expanded ? cardRef.current?.querySelector<HTMLElement>('.resource-card-body > .statement-list > .add-property-row .input-field') : undefined;

		if (field) {
			setAddPending(false);
			field.focus();
		}
	}, [addPending, expanded, cardBody]);

	// A card asked to take the focus takes it where it is asked.
	useEffect(() => {
		if (focusPlace) {
			setFocusRequest(_requestOf(focusPlace, expanded));
		}
		// Only when it is asked anew.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [focusPlace]);

	// The focus follows a card that collapsed or expanded by a key, once the card is drawn.
	useEffect(() => {
		const card = cardRef.current;

		if (card && focusRequest && _focusAfterToggle(card, focusRequest)) {
			setFocusRequest(undefined);
			onFocusTaken?.();
		}
	}, [focusRequest, expanded, cardBody, onFocusTaken]);

	const addProperty = writable && !draft
		? (): void => {
			if (!expanded) {
				onToggle(cardHeader.subject);
			}

			setAddPending(true);
		}
		: undefined;

	const removeResource = draft ? draft.onGiveUp : !readOnly && onRemoveResource ? (): void => onRemoveResource(cardHeader.subject) : undefined;

	useFormEditorCommand(cardRef, (command: FormEditorCommand, target: Element): boolean => {
		if (command === 'collapseCard' || command === 'expandCard') {
			if (expanded !== (command === 'expandCard')) {
				toggle();
			}

			setFocusRequest(command === 'collapseCard' ? 'chevron' : 'body');

			return true;
		}

		if (_runEdgeCommand(command, target, { card: cardRef.current, expanded, toggle, setFocusRequest })) {
			return true;
		}

		// A row, a nested card and a comment act on what is left by themselves.
		if (target.closest('.statement-line, .comment-field')) {
			return false;
		}

		return _runCardCommand(command, { menu, addProperty, removeResource, placeActions: draft ? undefined : placeActions });
	});

	return { cardRef, cardBody, stale, revealed, draft, cardEvents: { onBlur, onKeyDown }, toggle, showsStatements, nestedCollapse, nestedActions, menu, addProperty };
}

/**
 * What a card acts on a command with.
 */
interface CardCommandContext {
	/**
	 * The ⋮ menu of the card.
	 */
	menu: MenuControl;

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
		case 'insertAbove':
		case 'insertBelow':
			return _insertBeside(command === 'insertAbove' ? placeActions?.insertAbove : placeActions?.insertBelow, addProperty);
		case 'insertPropertyAfterField':
			addProperty?.();
			return addProperty !== undefined;
		case 'insertCommentAbove':
			placeActions?.onComment?.();
			return placeActions?.onComment !== undefined;
		case 'moveUp':
			placeActions?.moveUp?.();
			return true;
		case 'moveDown':
			placeActions?.moveDown?.();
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
 * Insert beside a card, which opens the menu of the insertion point on that side of it; a card
 * with no place among the blocks, such as the header of the document, adds a property instead.
 * @param insert Opens the menu of the insertion point beside the card, where the card has a place.
 * @param addProperty Adds a property to the card, where it takes one.
 * @returns Whether the card acted.
 */
function _insertBeside(insert: (() => void) | undefined, addProperty: (() => void) | undefined): boolean {
	const action = insert ?? addProperty;

	action?.();

	return action !== undefined;
}

/**
 * Move the focus of a card that collapsed or expanded: to its chevron, into the values of its first
 * row that takes it, else to its Add property row, to its type, or to its last field.
 * @param card The element of the card.
 * @param request Where the focus goes.
 * @returns Whether the focus is there, or `false` while the statements of the card are not drawn.
 */
function _focusAfterToggle(card: HTMLElement, request: CardFocusRequest): boolean {
	if (request === 'chevron') {
		card.querySelector<HTMLElement>(CHEVRON_SELECTOR)?.focus();

		return true;
	}

	if (!card.classList.contains('is-expanded')) {
		return false;
	}

	if (request === 'label') {
		return _focusLabel(card);
	}

	if (request === 'body') {
		return focusCardStart(card);
	}

	const list = card.querySelector<HTMLElement>(LIST_SELECTOR);

	return list !== null && focusCardEdge(list, request === 'end' ? -1 : 1, request === 'type' ? _typeColumnOf(list) : undefined);
}

/**
 * Where the focus goes in a card asked to take it at a place.
 * @param place The place.
 * @param expanded Whether the card is expanded; a collapsed one takes it at its chevron.
 * @returns Where the focus goes.
 */
function _requestOf(place: CardFocusPlace, expanded: boolean): CardFocusRequest {
	if (!expanded || place === 'chevron') {
		return 'chevron';
	}

	if (place === 'label') {
		return 'label';
	}

	return place === 'end' ? 'end' : 'body';
}

/**
 * Put the focus into the value of the row an expanded card is titled by, else at its start, as the
 * card has no label then, or none written as a field.
 * @param card The element of the card.
 * @returns Whether a field took the focus.
 */
function _focusLabel(card: HTMLElement): boolean {
	const row = card.querySelector<HTMLElement>(LABEL_ROW_SELECTOR);

	return (row !== null && focusCardEdge(row, 1, 'value')) || focusCardStart(card);
}

/**
 * What a card moves the focus at its edges with.
 */
interface CardEdgeContext {
	/**
	 * The element of the card.
	 */
	card: HTMLElement | null;

	/**
	 * Whether the card is expanded.
	 */
	expanded: boolean;

	/**
	 * Collapses or expands the card.
	 */
	toggle: () => void;

	/**
	 * Asks for the focus once the card collapsed or expanded.
	 */
	setFocusRequest: (request: CardFocusRequest) => void;
}

/**
 * Move the focus at the edges of a card, as the moves of the list of the card go on there: Ctrl+↑
 * from the first field to the chevron, Ctrl+↓ from the chevron of an expanded card into its first
 * field; Ctrl+→ on the chevron of a collapsed card expands it, and on that of an expanded card goes
 * on to its type, into the values of the row of the types where the title bar holds it; Ctrl+← on the
 * first predicate of the card, its type where it shows one, or in the row of the types in the title
 * bar, goes back to the chevron, and on the chevron of an expanded
 * card collapses it. What goes past a card
 * is left to the list of the cards.
 * @param command The command.
 * @param target The element with the focus.
 * @param context What the card moves the focus with.
 * @returns Whether the card moved the focus.
 */
function _runEdgeCommand(command: FormEditorCommand, target: Element, context: CardEdgeContext): boolean {
	const { card, expanded, toggle, setFocusRequest } = context;
	const chevron = card?.querySelector<HTMLElement>(CHEVRON_SELECTOR);
	const list = card?.querySelector<HTMLElement>(LIST_SELECTOR);

	if (!chevron) {
		return false;
	}

	const onChevron = chevron.contains(target);

	switch (command) {
		case 'focusPreviousRow':
			return !!list && _holdsStop(list, target) && _focus(chevron);
		case 'focusNextRow':
			return onChevron && expanded && !!list && focusCardEdge(list, 1);
		case 'focusNextCell':
			if (onChevron && !expanded) {
				toggle();
			} else if (onChevron) {
				setFocusRequest('type');
			}

			return onChevron;
		case 'focusPreviousCell':
			if (onChevron && expanded) {
				toggle();
				setFocusRequest('chevron');
			}

			return onChevron || (!!list && _isCardStartOf(list, target) && _focus(chevron));
		default:
			return false;
	}
}

/**
 * Indicate whether an element is where a card starts for Ctrl+←: in the row of the types where the
 * title bar of the card holds it, whose predicate takes no focus, else the predicate of the first
 * row of the list of the card, or a field in it.
 * @param list The list of the card.
 * @param target The element.
 * @returns `true` at the start of the card.
 */
function _isCardStartOf(list: HTMLElement, target: Element): boolean {
	const typeRowSlot = getTypeRowSlotOf(list);

	if (typeRowSlot) {
		return typeRowSlot.contains(target);
	}

	const predicate = target.closest('.statement-predicate');

	return predicate !== null && predicate.parentElement?.parentElement === getRowsOf(list)[0];
}

/**
 * The column the focus goes to the type of a card in: the values of the row of the types where
 * the title bar holds it, as its predicate takes no focus there, else the predicates.
 * @param list The list of the card.
 * @returns The column.
 */
function _typeColumnOf(list: HTMLElement): 'predicate' | 'value' {
	return getTypeRowSlotOf(list) ? 'value' : 'predicate';
}

/**
 * Indicate whether an element is in the rows of a card: in its list, or in the row of its types
 * where the title bar of the card holds it.
 * @param list The list of the card.
 * @param target The element.
 * @returns `true` for an element in the rows.
 */
function _holdsStop(list: HTMLElement, target: Element): boolean {
	return list.contains(target) || getTypeRowSlotOf(list)?.contains(target) === true;
}

/**
 * Put the focus on an element.
 * @param element The element.
 * @returns `true`, as the element took the focus.
 */
function _focus(element: HTMLElement): boolean {
	element.focus();

	return true;
}

/**
 * What the menu of an expanded card offers for its nested cards, where it holds any.
 * @param cardBody The statements of the expanded card, absent while collapsed.
 * @param setNestedCollapse Sets whether the nested cards are collapsed.
 * @returns The actions of the menu.
 */
function _nestedActionsOf(cardBody: ResourceCardBodyData | undefined, setNestedCollapse: Dispatch<SetStateAction<NestedCardsCollapse>>): Pick<ContextMenuActions, 'expandAll' | 'collapseAll'> {
	const hasNested = cardBody?.predicates.some(property => property.values.some(holdsNestedCard)) === true;

	if (!hasNested) {
		return {};
	}

	const collapseNested = (collapsed: boolean): void => setNestedCollapse(current => ({ collapsed, revision: current.revision + 1 }));

	return { expandAll: () => collapseNested(false), collapseAll: () => collapseNested(true) };
}
