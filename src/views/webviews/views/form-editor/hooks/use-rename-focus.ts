import { useCallback, useEffect, useRef } from 'react';

/**
 * How long the focus waits for the card of a renamed resource to be drawn anew, in milliseconds.
 */
const RESTORE_TIMEOUT_MS = 3000;

/**
 * Keep the focus where it was in the card of a renamed resource. The list keys a card by the IRI of
 * its resource, so a rename draws the card anew under its new key, and the element that had the
 * focus goes with the old card. That element is known by its tag and accessible name, and by how
 * many elements of the card before it have both, which holds while the edit that renamed the
 * resource changes the rows around it; the focus goes to the same element of the new card, with
 * the caret where it stood in a text, as it is drawn, and drawn again as its statements arrive, until a while has passed or the focus moved
 * on.
 * @param root The element the cards of the list are drawn in.
 * @returns Takes the focus over from the card of a resource to that of its new IRI.
 */
export function useRenameFocus(root: HTMLElement | null): (key: string, renamedKey: string) => void {
	const stopRef = useRef<() => void>(undefined);

	useEffect(() => () => stopRef.current?.(), []);

	return useCallback((key: string, renamedKey: string) => {
		const active = document.activeElement;
		const card = active instanceof HTMLElement ? _cardOf(root, key) : undefined;

		if (!root || !card || !(active instanceof HTMLElement) || !card.contains(active)) {
			return;
		}

		const place = _placeOf(card, active);
		const selection = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement ? [active.selectionStart, active.selectionEnd] : undefined;

		stopRef.current?.();

		let restored: HTMLElement | undefined;

		// Takes the focus where the new card draws the element, again when the card draws it anew
		// as its statements arrive; true once the focus moved on to another element.
		const restore = (): boolean => {
			const focused = document.activeElement;

			if (focused === active || focused === restored) {
				return false;
			}

			if (focused !== null && focused !== document.body) {
				return true;
			}

			restored = _elementAt(_cardOf(root, renamedKey), place);
			restored?.focus();

			if (selection && (restored instanceof HTMLTextAreaElement || restored instanceof HTMLInputElement)) {
				restored.setSelectionRange(selection[0], selection[1]);
			}

			return false;
		};

		const observer = new MutationObserver(() => restore() && stop());
		const timer = setTimeout(() => stop(), RESTORE_TIMEOUT_MS);
		const stop = (): void => {
			observer.disconnect();
			clearTimeout(timer);
			stopRef.current = undefined;
		};

		stopRef.current = stop;
		observer.observe(root, { childList: true, subtree: true });
	}, [root]);
}

/**
 * The card of a block of the list, by the key of its block.
 * @param root The element the cards are drawn in.
 * @param key The key of the block.
 * @returns The card, if it is drawn.
 */
function _cardOf(root: HTMLElement | null, key: string): HTMLElement | undefined {
	return root?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(key)}"]`) ?? undefined;
}

/**
 * Where an element of a card is: its tag, its accessible name and its index among the elements
 * of the card that have both.
 */
interface ElementPlace {
	/**
	 * The tag of the element.
	 */
	tagName: string;

	/**
	 * The accessible name of the element, empty for none.
	 */
	name: string;

	/**
	 * The index of the element among those of the card with the same tag and name.
	 */
	index: number;
}

/**
 * Tell where an element of a card is.
 * @param card The card.
 * @param element The element inside it.
 * @returns The place.
 */
function _placeOf(card: Element, element: HTMLElement): ElementPlace {
	const place = { tagName: element.tagName, name: element.getAttribute('aria-label') ?? '', index: 0 };

	return { ...place, index: _elementsAt(card, place).indexOf(element) };
}

/**
 * The element of a card at a place.
 * @param card The card, if it is drawn.
 * @param place The place.
 * @returns The element, if the card draws it.
 */
function _elementAt(card: Element | undefined, place: ElementPlace): HTMLElement | undefined {
	return card ? _elementsAt(card, place)[place.index] : undefined;
}

/**
 * The elements of a card with the tag and the accessible name of a place, in document order.
 * @param card The card.
 * @param place The place.
 * @returns The elements.
 */
function _elementsAt(card: Element, place: Omit<ElementPlace, 'index'>): HTMLElement[] {
	return Array.from(card.getElementsByTagName(place.tagName)).filter((element): element is HTMLElement => element instanceof HTMLElement && (element.getAttribute('aria-label') ?? '') === place.name);
}
