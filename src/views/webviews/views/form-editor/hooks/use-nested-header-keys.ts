import { RefObject, useEffect, useState } from 'react';
import { FormEditorCommand } from '../form-editor-command';
import { NestedCollapse } from './use-nested-collapse';

/**
 * Where the focus goes once the keys of its header collapsed or expanded a nested card: to the
 * chevron, or to the type the header starts with.
 */
type HeaderFocus = 'chevron' | 'type';

/**
 * The header of a nested card among the rows of its list.
 */
const HEADER_SELECTOR = ':scope > .statement-line.is-card-header';

/**
 * The chevron of a header.
 */
const CHEVRON_SELECTOR = '.nested-card-chevron';

/**
 * The type a header starts with, which only reads.
 */
const TYPE_SELECTOR = ':scope > .statement-cells > .statement-predicate';

/**
 * Open and close a nested card by Ctrl+→ and Ctrl+← in its header, as the cells of a row are walked:
 * Ctrl+→ on the chevron of a collapsed card expands it, the chevron keeping the focus, and on that of
 * an expanded card goes on to its type; Ctrl+← on the type goes back to the chevron, and on the
 * chevron of an expanded card collapses it, the chevron keeping the focus.
 * The other keys of the header are left to the list of the card the focus moves in.
 * @param listRef Holds the list of the nested card.
 * @param collapse Whether the card is collapsed, and what toggles it.
 * @returns Acts on a command run in the header; `true` where it did.
 */
export function useNestedHeaderKeys(listRef: RefObject<HTMLElement | null>, collapse: NestedCollapse): (command: FormEditorCommand, target: Element) => boolean {
	const [request, setRequest] = useState<HeaderFocus>();

	// The focus goes where it was asked once the card shows as asked.
	useEffect(() => {
		const header = listRef.current?.querySelector<HTMLElement>(HEADER_SELECTOR);

		if (!request || !header) {
			return;
		}

		header.querySelector<HTMLElement>(request === 'chevron' ? CHEVRON_SELECTOR : TYPE_SELECTOR)?.focus();
		setRequest(undefined);
	}, [request, collapse.value, listRef]);

	return (command: FormEditorCommand, target: Element): boolean => {
		const header = listRef.current?.querySelector(HEADER_SELECTOR);

		if (!header || target.closest('.statement-line') !== header) {
			return false;
		}

		const onChevron = target.closest(CHEVRON_SELECTOR) !== null;
		const onType = header.querySelector(TYPE_SELECTOR) === target;

		if (command === 'focusNextCell' && onChevron) {
			if (collapse.value) {
				collapse.toggle();
			} else {
				setRequest('type');
			}

			return true;
		}

		if (command === 'focusPreviousCell' && onType) {
			setRequest('chevron');

			return true;
		}

		if (command === 'focusPreviousCell' && onChevron && !collapse.value) {
			collapse.toggle();

			return true;
		}

		return false;
	};
}
