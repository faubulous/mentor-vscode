import { NamedNode } from '@rdfjs/types';
import { RefObject, useEffect, useRef } from 'react';
import { focusRowField } from '../components/row-focus';
import { StatementRowEntry } from '../state/statement-rows';

/**
 * Put the focus into the value of the label of a new resource once its card offers its placeholder
 * rows: into the row of the most preferred label predicate among them, as the label is what a new
 * resource is given first. The rows keep their order. It happens once per card, and only while the
 * focus is still in the type the resource was described with, or nowhere, so that it never takes
 * the focus from a field the user went on to.
 * @param listRef The element of the list of the rows.
 * @param entries The rows of the card.
 * @param labelPredicates The predicates of labels, most preferred first.
 */
export function usePlaceholderFocus(listRef: RefObject<HTMLElement | null>, entries: readonly StatementRowEntry[], labelPredicates: readonly NamedNode[]): void {
	const focusedRef = useRef(false);

	useEffect(() => {
		const list = listRef.current;
		const placeholders = entries.flatMap(entry => entry.placeholder ? [entry.placeholder.predicate] : []);

		if (focusedRef.current || !list || placeholders.length === 0) {
			return;
		}

		focusedRef.current = true;

		const label = labelPredicates.find(predicate => placeholders.includes(predicate.value));
		const row = label ? list.querySelector<HTMLElement>(`:scope > .statement-line.is-placeholder[data-predicate="${CSS.escape(label.value)}"]`) : null;

		if (row && _focusIsInType(list)) {
			focusRowField(row, 'value');
		}
	}, [listRef, entries, labelPredicates]);
}

/**
 * Indicate whether the focus is in the type of the card of a list, or nowhere.
 * @param list The element of the list.
 * @returns `true` where it is.
 */
function _focusIsInType(list: HTMLElement): boolean {
	const active = list.ownerDocument.activeElement;
	const card = list.closest('.resource-card');

	return !active || active === list.ownerDocument.body || (card?.contains(active) === true && active.closest('.is-types-row') !== null);
}
