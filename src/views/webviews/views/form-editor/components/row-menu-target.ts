import { BlankNode, NamedNode } from '@rdfjs/types';
import { StatementValue } from '@src/services/editing/statement-value';
import { PredicateData, TermData } from '../form-editor-model';
import { IFormClipboardService } from '../services/form-clipboard-service.interface';
import { ContextMenuTarget } from '../state/context-menu-target';
import { RowActions } from './row-actions';

/**
 * How the nested cards a row holds fold, which its menu expands and collapses.
 */
export interface RowNestedCards {
	/**
	 * Whether a nested card the row holds is expanded, which names the item that toggles them.
	 */
	expanded: boolean;

	/**
	 * Expand the nested cards the row holds, or collapse them, but not those inside them.
	 */
	toggle: () => void;

	/**
	 * Expand every nested card in the row, or collapse it, those inside them included.
	 * @param collapsed Whether the cards collapse.
	 */
	collapseAll: (collapsed: boolean) => void;
}

/**
 * A row and what its menu acts with.
 */
export interface RowMenuInput {
	/**
	 * The predicate of the row.
	 */
	predicate: NamedNode;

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
	 * How the nested cards of the row fold, where it holds any.
	 */
	nested?: RowNestedCards;

	/**
	 * Puts the row on the clipboard.
	 */
	clipboard?: IFormClipboardService;

	/**
	 * Shows an offset of the document in a text editor.
	 */
	onRevealOffset?: (version: number, offset?: number) => void;
}

/**
 * The target of the menu of a row: Reveal in Editor where the document writes the predicate, the
 * folding of the nested cards it holds, Insert Above and Below, the moves, Cut and Copy of its
 * statement, Copy IRI of its predicate, and Remove. A row of nothing but inferred values keeps only
 * what reads it.
 * @param input The row and what its menu acts with.
 * @returns The target.
 */
export function getRowMenuTarget(input: RowMenuInput): ContextMenuTarget {
	const { predicate, property, inferred, subject, version, actions, nested, clipboard, onRevealOffset } = input;
	const values = _statementValuesOf(property, inferred);
	const anchor = property?.predicate.anchor;
	const copy = clipboard && values.length > 0 ? (): void => clipboard.copyStatement({ subject, predicate: predicate.value, values }, version) : undefined;
	const remove = actions.onRemove;
	const insert = actions.onInsert;

	return {
		kind: 'row',
		expanded: nested?.expanded,
		inferred: (property?.values.length ?? 0) === 0 && inferred.length > 0,
		actions: {
			revealInEditor: anchor !== undefined && onRevealOffset ? () => onRevealOffset(version, anchor) : undefined,
			toggle: nested?.toggle,
			expandAll: nested ? () => nested.collapseAll(false) : undefined,
			collapseAll: nested ? () => nested.collapseAll(true) : undefined,
			insertAbove: insert ? () => insert('above') : undefined,
			insertBelow: insert ? () => insert('below') : undefined,
			moveUp: actions.onMoveUp,
			moveDown: actions.onMoveDown,
			cut: copy && remove ? () => {
				copy();
				remove();
			} : undefined,
			copy,
			copyIri: () => void navigator.clipboard.writeText(predicate.value),
			remove
		}
	};
}

/**
 * The values a row puts on the clipboard: those the document writes, as they are written, else
 * the terms the reasoner infers, as the document would write them; a blank node it infers has no
 * statements to copy.
 * @param property The statements the document writes for the row.
 * @param inferred The values the reasoner infers for the row.
 * @returns The values.
 */
function _statementValuesOf(property: PredicateData | undefined, inferred: readonly TermData[]): StatementValue[] {
	const written = (property?.values ?? []).flatMap((view): StatementValue[] => view.anchor !== undefined ? [{ kind: 'copy', anchor: view.anchor }] : []);

	if (written.length > 0) {
		return written;
	}

	return inferred.flatMap((view): StatementValue[] => view.term.termType !== 'BlankNode' ? [{ kind: 'term', term: view.term }] : []);
}
