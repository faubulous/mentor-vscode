import { ReactNode } from 'react';
import { TermData } from '../form-editor-model';
import { CommentScope } from '../state/comment-scope';
import { RowValue } from '../state/row-value';
import { ValueReorder } from '../hooks/use-value-reorder';
import { useValueReadingCommands } from '../hooks/use-value-reading-commands';
import { ContextMenuActions } from '../state/context-menu-target';
import { DraftResourceCard } from './draft-resource-card';
import { canEditListItems, ListValueField } from './list-value-field';
import { LiteralValueField } from './literal-value-field';
import { NestedCardActions } from './nested-resource-card';
import { RowGrip } from './row-grip';
import { EditedRow } from './edited-row';
import { StatementRowContext } from './statement-row-context';
import { TermValue } from './term-value';

/**
 * Properties of the {@link StatementValueCell} component.
 */
export interface StatementValueCellProps extends StatementRowContext {
	/**
	 * The value.
	 */
	value: RowValue;

	/**
	 * The view the value is shown with.
	 */
	view: TermData;

	/**
	 * The index of the value among the values of its statement.
	 */
	index: number;

	/**
	 * The row the value belongs to, where it is edited.
	 */
	edited?: EditedRow;

	/**
	 * The comment written above the value, where it has one or one is asked for.
	 */
	comment?: ReactNode;

	/**
	 * Where the comments of the values of the row are written, which the keys of a nested card ask
	 * for.
	 */
	scope: CommentScope;

	/**
	 * How the value moves among the values of its row that stand whole, where it takes part.
	 */
	reorder?: ValueReorder;

	/**
	 * Whether the property of the row takes Markdown, which its text values are shown and edited as.
	 */
	markdown?: boolean;
}

/**
 * A literal, a blank node or a list of a statement on a line of its own, with the comment lines
 * written above it, which the nested card of a blank node shows in its header. Where its row is
 * edited, a literal is its field, a blank node its nested card with the commands of its row, and a
 * list the box of its items; otherwise the value is shown as it is read. A value that moves among
 * the values of its row that stand whole has a grip before it, in the gap before the values, shown
 * while the pointer or the focus is on it; a nested card has none, as it is dragged by its type
 * label. A line marks where a dragged value drops.
 * @param props The value, its row and where the row stands.
 * @returns The value.
 */
export function StatementValueCell({ value, view, index, edited, comment, scope, reorder, markdown = false, ...context }: StatementValueCellProps): React.JSX.Element {
	const isNode = view.nested !== undefined || (value.kind === 'term' && value.node !== undefined);
	const classes = ['statement-value', ...(isNode ? ['is-node'] : []), ...(view.inferred ? ['is-inferred'] : []), ...(reorder?.dragged ? ['is-dragged'] : []), ...(reorder?.dropPlacement ? [`is-drop-${reorder.dropPlacement}`] : [])];
	const reading = useValueReadingCommands(view, context.dataService.version);
	const shown = edited ? _editedValue({ value, view, index, edited, context, scope, reorder, markdown, reading }) : <TermValue view={view} markdown={markdown} nestedActions={reading} {...context} />;

	return (
		<span className={classes.join(' ')} data-value-index={index} data-whole-index={reorder ? index : undefined}>
			{comment}
			{reorder
				? (
					<span className="statement-value-movable">
						{!isNode && <span className="value-grip"><RowGrip label={`value ${index + 1}`} {...reorder.grip} /></span>}
						{shown}
					</span>
				)
				: shown}
		</span>
	);
}

/**
 * A value of an edited row: a literal as its field, a new blank node as the card that asks for its
 * type, a copy or a pasted node on its way as the value it stands for, a blank node as its nested
 * card with the commands of its row, a list as the box of its items, which are edited in place, and
 * anything else, a list holding another list too, as it is read.
 * @param shown The value and its row.
 * @returns The value.
 */
function _editedValue(shown: EditedValue): React.JSX.Element {
	const { value, view, index, edited, context, scope, reorder, markdown, reading } = shown;

	if (value.kind === 'term' && (value.node?.copyOf || value.node?.pasted)) {
		return <TermValue view={view} {...context} />;
	}

	if (value.kind === 'term' && value.node) {
		return <DraftResourceCard type={value.node.type} index={index} edited={edited} />;
	}

	if (view.term.termType === 'Literal' && !view.collection) {
		return <LiteralValueField view={view} index={index} edited={edited} markdown={markdown} />;
	}

	if (view.nested) {
		return <TermValue view={view} {...context} nestedActions={_nestedActionsOf(index, edited, scope, reorder, reading)} />;
	}

	// A list whose items are edited is the box of its items, which has no button of its own.
	if (view.collection && canEditListItems(view)) {
		return (
			<span className="statement-value-whole" data-value-index={index}>
				<ListValueField value={value} view={view} index={index} edited={edited} {...context} />
			</span>
		);
	}

	return (
		<span className="statement-value-whole" data-value-index={index}>
			<TermValue view={view} {...context} />
		</span>
	);
}

/**
 * A value of an edited row, with what it needs to be shown.
 */
interface EditedValue {
	/**
	 * The value.
	 */
	value: RowValue;

	/**
	 * The view of the value.
	 */
	view: TermData;

	/**
	 * The index of the value.
	 */
	index: number;

	/**
	 * The row.
	 */
	edited: EditedRow;

	/**
	 * Where the row stands.
	 */
	context: StatementRowContext;

	/**
	 * Where the comments of the values of the row are written.
	 */
	scope: CommentScope;

	/**
	 * How the value moves among the whole values of its row, where it does.
	 */
	reorder: ValueReorder | undefined;

	/**
	 * Whether the property of the row takes Markdown.
	 */
	markdown: boolean;

	/**
	 * The commands of the menu of the value that read it.
	 */
	reading: Pick<ContextMenuActions, 'revealInEditor' | 'copy'>;
}

/**
 * What the row does with the blank node of its nested card: reveal, copy, cut and remove it from
 * its menu, comment on it and move it by its keys, and drag it by the type label of its card.
 * @param index The index of the node among the values of the row.
 * @param edited The row.
 * @param scope Where the comments of the values of the row are written.
 * @param reorder How the node moves among the whole values of its row, where it does.
 * @param reading The commands that read the node.
 * @returns The actions.
 */
function _nestedActionsOf(index: number, edited: EditedRow, scope: CommentScope, reorder: ValueReorder | undefined, reading: Pick<ContextMenuActions, 'revealInEditor' | 'copy'>): NestedCardActions {
	const onDraft = scope.onDraft;
	const remove = (): void => {
		edited.editor.removeValue(index);
		edited.editor.confirm();
	};

	return {
		...reading,
		cut: reading.copy ? () => {
			reading.copy?.();
			remove();
		} : undefined,
		remove,
		onComment: onDraft ? () => onDraft(index) : undefined,
		moveUp: reorder?.grip.onMoveUp,
		moveDown: reorder?.grip.onMoveDown,
		drag: reorder ? { onDragStart: reorder.grip.onDragStart, onDragEnd: reorder.grip.onDragEnd } : undefined
	};
}
