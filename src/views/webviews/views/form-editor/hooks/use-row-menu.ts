import { RefObject } from 'react';
import { BlankNode, NamedNode, Term } from '@rdfjs/types';
import { PredicateData, TermData } from '../form-editor-model';
import { RowActions } from '../components/row-actions';
import { getRowMenuTarget, RowNestedCards } from '../components/row-menu-target';
import { ContextMenuTarget } from '../state/context-menu-target';
import { useFormEditorContext } from '../state/form-editor-context';
import { ValueMenuTools } from '../state/value-menu-actions';
import { MenuControl, useMenu } from './use-menu';
import { NestedCollapseScope, useNestedCollapseScope } from './use-nested-collapse-scope';

/**
 * A row, and whether and how its menu opens.
 */
export interface RowMenuOptions {
	/**
	 * Holds the element of the row.
	 */
	rowRef: RefObject<HTMLDivElement | null>;

	/**
	 * The predicate of the row, where it has one; only an IRI has a menu.
	 */
	predicate: Term | undefined;

	/**
	 * Whether the row has a menu: a header leaves its menu to its card, and a row for a new
	 * statement has none yet.
	 */
	offered: boolean;

	/**
	 * Whether the menu hangs from the handle of the row, which a right-click opens it under.
	 */
	atHandle: boolean;

	/**
	 * The statements the document writes for the row, where it writes any.
	 */
	property?: PredicateData;

	/**
	 * The values the reasoner infers for the row.
	 */
	inferred: readonly TermData[];

	/**
	 * The resource the row belongs to.
	 */
	subject: NamedNode | BlankNode;

	/**
	 * The version of the document the anchors of the row are of.
	 */
	version: number;

	/**
	 * What the row does with its property, where it is edited.
	 */
	actions: RowActions;

	/**
	 * Whether the row holds nested cards, which its menu expands and collapses.
	 */
	holdsNestedCards: boolean;
}

/**
 * The menu of a row, and what the menus of its values reach beyond them with.
 */
export interface RowMenu {
	/**
	 * The menu.
	 */
	control: MenuControl;

	/**
	 * The folding of the nested cards in the row, which Expand All and Collapse All set.
	 */
	nestedScope: NestedCollapseScope;

	/**
	 * What the menu acts on; absent where the row has no menu.
	 */
	target?: ContextMenuTarget;

	/**
	 * What the menus of the values of the row reach beyond them with.
	 */
	valueTools: ValueMenuTools;
}

/**
 * Keep the menu of a row, which hangs from its handle where it is edited and opens at the pointer
 * otherwise; a right-click in its predicate field opens it too.
 * @param options The row.
 * @returns The menu.
 */
export function useRowMenu(options: RowMenuOptions): RowMenu {
	const { rowRef, predicate, offered, atHandle, holdsNestedCards, ...row } = options;
	const control = useMenu({ contextMenuAtButton: atHandle, textFieldsIn: '.statement-predicate' });
	const nestedScope = useNestedCollapseScope();
	const { clipboard, onRevealOffset, onGoToDefinition } = useFormEditorContext();
	const target = offered && predicate?.termType === 'NamedNode' ? getRowMenuTarget({
		...row,
		predicate,
		nested: holdsNestedCards ? _nestedCardsOf(rowRef, control.placement !== undefined, nestedScope.collapseAll) : undefined,
		clipboard,
		onRevealOffset
	}) : undefined;

	return { control, nestedScope, target, valueTools: { version: row.version, onRevealOffset, onGoToDefinition } };
}

/**
 * How the nested cards a row holds fold, as its menu expands and collapses them: the cards the row
 * holds itself, the toggle naming them by whether one of them is expanded.
 * @param rowRef Holds the element of the row.
 * @param menuOpen Whether the menu of the row is open, which reads the state of the cards.
 * @param collapseAll Expands or collapses every nested card in the row.
 * @returns The folding of the cards.
 */
function _nestedCardsOf(rowRef: RefObject<HTMLDivElement | null>, menuOpen: boolean, collapseAll: (collapsed: boolean) => void): RowNestedCards {
	const cardsOf = (row: HTMLElement | null): HTMLElement[] => row
		? Array.from(row.querySelectorAll<HTMLElement>('.resource-card.is-nested')).filter(card => card.parentElement?.closest('.statement-line') === row)
		: [];
	const isExpanded = (card: HTMLElement): boolean => card.querySelector(':scope > .statement-list.is-collapsed') === null;
	const anyExpanded = (): boolean => cardsOf(rowRef.current).some(isExpanded);

	return {
		expanded: menuOpen && anyExpanded(),
		toggle: () => {
			const expanded = anyExpanded();

			for (const card of cardsOf(rowRef.current).filter(other => isExpanded(other) === expanded)) {
				card.querySelector<HTMLElement>('.nested-card-chevron')?.click();
			}
		},
		collapseAll
	};
}
