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
 * Open and close a nested card by keys. Ctrl+→ and Ctrl+← in its header walk it as the cells of a
 * row: Ctrl+→ on the chevron of a collapsed card expands it, the chevron keeping the focus, and on
 * that of an expanded card goes on to its type; Ctrl+← on the type goes back to the chevron, and on
 * the chevron of an expanded card collapses it, the chevron keeping the focus. Ctrl+Shift+[ and
 * Ctrl+Shift+] from anywhere in the card fold the innermost card around the focus, and Ctrl+Shift+[
 * on a card that is collapsed already is left to the card around it, which folds one level out.
 * The other keys are left to the list of the card the focus moves in.
 * @param listRef Holds the list of the nested card.
 * @param collapse Whether the card is collapsed, and what toggles it.
 * @returns Acts on a command run in the card; `true` where it did.
 */
export function useNestedCardKeys(listRef: RefObject<HTMLElement | null>, collapse: NestedCollapse): (command: FormEditorCommand, target: Element) => boolean {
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
		if (command === 'collapseCard' || command === 'expandCard') {
			return _fold(command === 'collapseCard', collapse, setRequest);
		}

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

/**
 * Collapse or expand a nested card by Ctrl+Shift+[ or Ctrl+Shift+]: the focus goes to the chevron
 * of a card that collapsed, and stays where it is in one that expanded or was expanded already.
 * @param collapsing Whether the card is to collapse.
 * @param collapse Whether the card is collapsed, and what toggles it.
 * @param setRequest Asks for the focus once the card is drawn as asked.
 * @returns `false` for a card asked to collapse that is collapsed already, which leaves the key to
 * the card around it; `true` otherwise.
 */
function _fold(collapsing: boolean, collapse: NestedCollapse, setRequest: (request: HeaderFocus) => void): boolean {
	if (collapsing && collapse.value) {
		return false;
	}

	if (collapse.value !== collapsing) {
		collapse.toggle();
	}

	if (collapsing) {
		setRequest('chevron');
	}

	return true;
}
