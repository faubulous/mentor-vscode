import { KeyboardEvent, RefObject, useEffect, useState } from 'react';
import { isEnterOnExpander } from '../components/card-expander';
import { focusCardEdge } from '../components/focus-stops';
import { FormEditorCommand } from '../form-editor-command';
import { NestedCollapse } from './use-nested-collapse';

/**
 * Where the focus goes once the keys collapsed, expanded or entered a nested card: to its expander,
 * to the type its row of types starts with, or to the first field of its values.
 */
type CardFocus = 'expander' | 'type' | 'values';

/**
 * The list of the rows of a nested card, drawn once the card is open and its statements are there.
 */
const LIST_SELECTOR = ':scope > .statement-list';

/**
 * How the keys act on a nested card.
 */
export interface NestedCardKeys {
	/**
	 * Acts on a command run in the card; `true` where it did.
	 */
	runCommand: (command: FormEditorCommand, target: Element) => boolean;

	/**
	 * Goes into the card on Enter on its expander, as Enter goes into a cell of a notebook: the card
	 * opens where it is collapsed, and the first field of its values takes the focus.
	 */
	onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

/**
 * The expander of a nested card, in its own title bar.
 */
const EXPANDER_SELECTOR = ':scope > .nested-card-title-bar > .nested-card-chevron';

/**
 * The type the row of the types of a nested card starts with, which only reads.
 */
const TYPE_SELECTOR = ':scope > .statement-list > .statement-line.is-types-row > .statement-cells > .statement-predicate';

/**
 * Open, close and enter a nested card by keys, which walk its expander and its type as the cells of
 * a row. Ctrl+→ on the expander of a collapsed card expands it, the expander keeping the focus, and
 * on that of an expanded card goes on to its type; Ctrl+← on the type goes back to the expander,
 * and on the expander of an expanded card collapses it, the expander keeping the focus.
 * Ctrl+Shift+[ and Ctrl+Shift+] from anywhere in the card fold the innermost card around the focus,
 * and Ctrl+Shift+[ on a card that is collapsed already is left to the card around it, which folds
 * one level out. Enter on the expander goes into the card. The other keys are left to the rows and
 * the list the focus moves in.
 * @param cardRef Holds the nested card.
 * @param collapse Whether the card is collapsed, and what toggles it.
 * @param drawn The statements the card draws, which the first field of its values waits for.
 * @returns How the keys act on the card.
 */
export function useNestedCardKeys(cardRef: RefObject<HTMLElement | null>, collapse: NestedCollapse, drawn: unknown): NestedCardKeys {
	const [request, setRequest] = useState<CardFocus>();

	// The focus goes where it was asked once the card shows as asked.
	useEffect(() => {
		if (!request) {
			return;
		}

		if (request === 'values') {
			const list = cardRef.current?.querySelector<HTMLElement>(LIST_SELECTOR);

			// The card opens before its statements are drawn.
			if (!list) {
				return;
			}

			focusCardEdge(list, 1, 'value');
		} else {
			cardRef.current?.querySelector<HTMLElement>(request === 'expander' ? EXPANDER_SELECTOR : TYPE_SELECTOR)?.focus();
		}

		setRequest(undefined);
	}, [request, collapse.value, cardRef, drawn]);

	const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
		if (!isEnterOnExpander(event, cardRef.current?.querySelector(EXPANDER_SELECTOR))) {
			return;
		}

		event.preventDefault();
		event.stopPropagation();

		if (collapse.value) {
			collapse.toggle();
		}

		setRequest('values');
	};

	const runCommand = (command: FormEditorCommand, target: Element): boolean => {
		if (command === 'collapseCard' || command === 'expandCard') {
			return _fold(command === 'collapseCard', collapse, setRequest);
		}

		const card = cardRef.current;

		if (command === 'focusNextCell' && target === card?.querySelector(EXPANDER_SELECTOR)) {
			if (collapse.value) {
				collapse.toggle();
			} else {
				setRequest('type');
			}

			return true;
		}

		if (command === 'focusPreviousCell' && target === card?.querySelector(TYPE_SELECTOR)) {
			setRequest('expander');

			return true;
		}

		if (command === 'focusPreviousCell' && target === card?.querySelector(EXPANDER_SELECTOR) && !collapse.value) {
			collapse.toggle();

			return true;
		}

		return false;
	};

	return { runCommand, onKeyDown };
}

/**
 * Collapse or expand a nested card by Ctrl+Shift+[ or Ctrl+Shift+]: the focus goes to the expander
 * of a card that collapsed, and stays where it is in one that expanded or was expanded already.
 * @param collapsing Whether the card is to collapse.
 * @param collapse Whether the card is collapsed, and what toggles it.
 * @param setRequest Asks for the focus once the card is drawn as asked.
 * @returns `false` for a card asked to collapse that is collapsed already, which leaves the key to
 * the card around it; `true` otherwise.
 */
function _fold(collapsing: boolean, collapse: NestedCollapse, setRequest: (request: CardFocus) => void): boolean {
	if (collapsing && collapse.value) {
		return false;
	}

	if (collapse.value !== collapsing) {
		collapse.toggle();
	}

	if (collapsing) {
		setRequest('expander');
	}

	return true;
}
