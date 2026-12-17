import { focusRowField, getRowColumnOf, RowColumn } from './row-focus';

/**
 * A row or a card around the element with the focus, which the focus can go back to when the
 * element goes.
 */
interface FocusHolderData {
	/**
	 * The element of the row or the card.
	 */
	element: HTMLElement;

	/**
	 * The resource a card is about, by which a card drawn anew is found again; absent for a row.
	 */
	resourceId?: string;

	/**
	 * The property of a row, by which a row drawn anew is found again in its card; absent for a card.
	 */
	predicate?: string;
}

/**
 * Where the focus is in the form: the element with it, the rows and cards around it and the blocks
 * of the list around them, so that the focus can go to the nearest of them that is left when the
 * element goes, as when a row is drawn anew, a card is removed or a new text is written.
 */
export interface FocusPlaceData {
	/**
	 * The element with the focus.
	 */
	element: HTMLElement;

	/**
	 * The column of a row the element is in.
	 */
	column: RowColumn;

	/**
	 * The rows and cards around the element, innermost first.
	 */
	holders: FocusHolderData[];

	/**
	 * The block of the list the element is in, if any.
	 */
	blockId?: string;

	/**
	 * The block after the block of the element, if any.
	 */
	nextBlockId?: string;

	/**
	 * The block before the block of the element, if any.
	 */
	previousBlockId?: string;
}

/**
 * The rows and cards whose elements hold the focus.
 */
const HOLDER_SELECTOR = '.statement-line, .resource-card';

/**
 * The blocks of the list.
 */
const BLOCK_SELECTOR = '[data-block-id]';

/**
 * Take down where an element with the focus is in the form.
 * @param element The element with the focus.
 * @param root The form.
 * @returns Where the element is.
 */
export function getFocusPlace(element: HTMLElement, root: HTMLElement): FocusPlaceData {
	const holders: FocusHolderData[] = [];

	for (let holder = element.closest<HTMLElement>(HOLDER_SELECTOR); holder && root.contains(holder); holder = holder.parentElement?.closest<HTMLElement>(HOLDER_SELECTOR) ?? null) {
		holders.push({
			element: holder,
			resourceId: holder.getAttribute('data-resource-id') ?? undefined,
			predicate: holder.getAttribute('data-predicate') ?? undefined
		});
	}

	const block = element.closest<HTMLElement>(BLOCK_SELECTOR);

	return {
		element,
		column: getRowColumnOf(element),
		holders,
		blockId: block?.getAttribute('data-block-id') ?? undefined,
		nextBlockId: _blockIdOf(_siblingBlockOf(block, 1)),
		previousBlockId: _blockIdOf(_siblingBlockOf(block, -1))
	};
}

/**
 * Move the focus back to where an element that went had it: to the field of the same column of
 * the nearest row around it that is left, else to the expander of the nearest card around it,
 * else to the block it was in, the block after it or the block before it.
 * @param place Where the element was.
 * @param root The form.
 * @returns Whether an element took the focus.
 */
export function restoreFocusPlace(place: FocusPlaceData, root: HTMLElement): boolean {
	for (const index of place.holders.keys()) {
		const element = _currentElementOf(place.holders, index, root);

		if (!element) {
			continue;
		}

		if (element.matches('.statement-line') ? focusRowField(element, place.column) : _focusCardExpander(element)) {
			return true;
		}
	}

	return [place.blockId, place.nextBlockId, place.previousBlockId].some(blockId => _focusBlock(_blockOf(blockId, root)));
}

/**
 * The element of a row or a card that holds the focus as the form draws it now: the same element
 * while it is still drawn, a card drawn anew about the same resource, or a row drawn anew for the
 * same property in the card around it.
 * @param holders The rows and cards around the element with the focus, innermost first.
 * @param index The position of the row or the card among them.
 * @param root The form.
 * @returns The element; none when the row or the card went.
 */
function _currentElementOf(holders: FocusHolderData[], index: number, root: HTMLElement): HTMLElement | null {
	const holder = holders[index];

	if (holder.element.isConnected) {
		return holder.element;
	}

	if (holder.resourceId !== undefined) {
		return root.querySelector<HTMLElement>(`.resource-card[data-resource-id="${CSS.escape(holder.resourceId)}"]`);
	}

	const cardIndex = holders.findIndex((other, position) => position > index && other.resourceId !== undefined);
	const card = cardIndex >= 0 ? _currentElementOf(holders, cardIndex, root) : null;

	if (!card || holder.predicate === undefined) {
		return null;
	}

	const rows = Array.from(card.querySelectorAll<HTMLElement>(`.statement-line[data-predicate="${CSS.escape(holder.predicate)}"]`));

	return rows.find(row => row.closest('.resource-card') === card) ?? null;
}

/**
 * Move the focus to the expander of a card, not to one of a card nested in it.
 * @param card The card.
 * @returns Whether the expander took the focus.
 */
function _focusCardExpander(card: HTMLElement): boolean {
	const expander = Array.from(card.querySelectorAll<HTMLElement>('.card-expander')).find(element => element.closest('.resource-card') === card);

	return _focus(expander);
}

/**
 * Move the focus to a block of the list: to the expander of its card, or to the text of a comment.
 * @param block The block.
 * @returns Whether the block took the focus.
 */
function _focusBlock(block: HTMLElement | null): boolean {
	const card = block?.querySelector<HTMLElement>('.resource-card');

	if (card) {
		return _focusCardExpander(card);
	}

	return _focus(block?.querySelector<HTMLElement>('.comment-body[tabindex="0"]'));
}

/**
 * Move the focus to an element, if there is one and it takes it.
 * @param element The element.
 * @returns Whether the element took the focus.
 */
function _focus(element: HTMLElement | null | undefined): boolean {
	element?.focus();

	return element !== null && element !== undefined && document.activeElement === element;
}

/**
 * The block of the list with an identifier, as the form draws it now.
 * @param blockId The identifier.
 * @param root The form.
 * @returns The block; none when it is not drawn.
 */
function _blockOf(blockId: string | undefined, root: HTMLElement): HTMLElement | null {
	return blockId !== undefined ? root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"]`) : null;
}

/**
 * The block next to a block of the list.
 * @param block The block.
 * @param step `1` for the block after it, `-1` for the one before it.
 * @returns The block; none at the end of the list or of the drawn blocks.
 */
function _siblingBlockOf(block: HTMLElement | null, step: 1 | -1): Element | null {
	let sibling = step > 0 ? block?.nextElementSibling : block?.previousElementSibling;

	while (sibling && !sibling.matches(BLOCK_SELECTOR)) {
		sibling = step > 0 ? sibling.nextElementSibling : sibling.previousElementSibling;
	}

	return sibling ?? null;
}

/**
 * The identifier of a block of the list.
 * @param block The block.
 * @returns The identifier; none without a block.
 */
function _blockIdOf(block: Element | null): string | undefined {
	return block?.getAttribute('data-block-id') ?? undefined;
}
