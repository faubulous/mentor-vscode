import { createContext, useContext } from 'react';

/**
 * The class of the place in the title bar of an expanded card of the list that holds the row of the
 * types of the resource.
 */
export const TYPE_ROW_SLOT_CLASS = 'resource-card-type-slot';

/**
 * The place in the title bar of an expanded card of the list that the row of its types is drawn in,
 * while the list of its statements keeps the row: `null` while the title bar is not drawn yet, and
 * `undefined` where the row leads the list, as in a nested card or a collapsed one.
 */
export const TypeRowSlotContext = createContext<HTMLElement | null | undefined>(undefined);

/**
 * The place in the title bar of the card that the row of the types is drawn in.
 * @returns The element of the place; `null` while the title bar is not drawn yet, so the row waits
 * for it, and `undefined` where the row leads the list.
 */
export function useTypeRowSlot(): HTMLElement | null | undefined {
	return useContext(TypeRowSlotContext);
}

/**
 * The place in the title bar of a card of the list that holds the row of its types, where the list
 * of statements is the list of that card.
 * @param list The element of the list of statements.
 * @returns The element of the place; `null` for a nested list or where the title bar holds no row.
 */
export function getTypeRowSlotOf(list: Element): HTMLElement | null {
	const card = list.parentElement?.parentElement;

	if (!card?.classList.contains('resource-card') || card.querySelector(':scope > .resource-card-body > .statement-list') !== list) {
		return null;
	}

	return card.querySelector<HTMLElement>(`:scope > .resource-card-title-bar > .${TYPE_ROW_SLOT_CLASS}`);
}
