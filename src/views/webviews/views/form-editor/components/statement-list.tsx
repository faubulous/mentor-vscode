import { BlankNode, NamedNode } from '@rdfjs/types';
import { RDF } from '@faubulous/mentor-rdf/ontologies';
import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ResourceCardBodyData } from '../form-editor-model';
import { useRowReorder } from '../hooks/use-row-reorder';
import { useStatementRows } from '../hooks/use-statement-rows';
import { usePlaceholderRows } from '../hooks/use-placeholder-rows';
import { usePlaceholderFocus } from '../hooks/use-placeholder-focus';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { FormEditorCommand } from '../form-editor-command';
import { useStatementServices } from '../hooks/use-statement-services';
import { useDraftTypeRow } from '../hooks/use-draft-type-row';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { useFormEditorContext } from '../state/form-editor-context';
import { LeadingRow, StatementRowEntry } from '../state/statement-rows';
import { PropertyPosition } from '../state/property-position';
import { getCommentTarget } from '../state/comment-editor';
import { useResourceCardDraft } from '../state/resource-card-draft-context';
import { useTypeRowSlot } from '../state/type-row-slot-context';
import { CommentField } from './comment-field';
import { CommentLine } from './comment-line';
import { AddPropertyRow } from './add-property-row';
import { useAddPropertyActions } from '../hooks/use-add-property-actions';
import { leaveNestedCard, moveFocusAcrossRow, moveFocusInReadingOrder } from './focus-stops';
import { getAddPropertyFieldOf } from './row-focus';
import { RowHeader, StatementRow } from './statement-row';
import { getLabelPredicateOf } from '@src/services/resource/term-labels';

/**
 * Properties of the {@link StatementList} component.
 */
export interface StatementListProps {
	/**
	 * The resource with its statements.
	 */
	cardBody: ResourceCardBodyData;

	/**
	 * Whether the statements belong to an earlier document version while the current one loads.
	 */
	stale?: boolean;

	/**
	 * Supplies the statements of the blank nodes the values refer to.
	 */
	dataService: IResourceDataService;

	/**
	 * The nesting depth of the list: zero for a card of the list.
	 */
	depth: number;

	/**
	 * The resources that hold the list, which guard against cycles.
	 */
	visited: readonly (NamedNode | BlankNode)[];
}

/**
 * The row of the types leads the rows of every card, on every level.
 */
const TYPES_HEADER: RowHeader = { kind: 'types' };

/**
 * The row of the types in the title bar of an expanded card of the list, whose predicate takes no
 * input there.
 */
const TITLE_BAR_TYPES_HEADER: RowHeader = { kind: 'types', inTitleBar: true };

/**
 * The type leads the rows of every card, written `a` while the resource has none.
 */
const TYPE_ROW: LeadingRow = { predicates: [RDF.type], predicateText: 'a' };

/**
 * The statements of a card as rows, in document order, each with the comment lines written above
 * it, and the comment lines written after the last of them. Where the document can be written, the
 * rows are edited in place, except those whose values cannot all be kept by their place, which
 * only read, and the property actions row ends the card. It and the menu and the keys of a row
 * insert a row for a new statement, at the end or above or below the row, with the focus in its
 * predicate; the row closes again when it is left with nothing typed, and Escape gives it up and
 * returns the focus to where it was asked for. The card of a resource the form created offers the
 * properties resources of its types commonly have as placeholder rows after its other rows, until
 * the card is collapsed, and the focus goes on from its type to the row of its label; Escape in an
 * empty one and its remove button dismiss it. The row of the label a card of the list is titled
 * by shows it in the size of a title. The types of the resource lead the rows as the row of
 * `type`, asking to choose one while there is none, in a nested card as in a card of the list; an
 * expanded card of the list draws that row in its title bar, where it takes part in the moves of
 * the focus as the first row. The list is drawn only while its card is open. The context menu of a row inserts, moves and removes
 * its property, and its grip moves it among the other rows. The menu of the card collapses and
 * expands the nested cards all at once. Ctrl+↑ and Ctrl+↓ move the focus between the rows, in the
 * same column, and past the last row to the property actions row.
 * @param props The resource and where the list stands.
 * @returns The rows.
 */
export function StatementList({ cardBody, stale = false, dataService, depth, visited }: StatementListProps): React.JSX.Element {
	const { editing, readOnly, labelPredicates = [] } = useFormEditorContext();
	const editable = !readOnly && editing !== undefined;
	const nested = depth > 0;
	const services = useStatementServices(cardBody, editable);
	const draft = useResourceCardDraft();
	// The card of a resource the form created offers the properties resources of its types commonly have.
	const created = editable && !draft && editing.createdResources.has(cardBody.subject);
	const placeholderRows = usePlaceholderRows(cardBody.subject, dataService.version, created);
	const { entries, addRow: rowAdder, dismiss } = useStatementRows({
		cardBody,
		card: visited[0] ?? cardBody.subject,
		leadingRow: TYPE_ROW,
		version: dataService.version,
		stale,
		editing: editable ? editing : undefined,
		services,
		placeholderRows
	});
	const [focusedRowId, setFocusedRowId] = useState<number>();
	const leadingEntry = _leadingEntryOf(entries, TYPE_ROW);
	// A draft takes no other property until its type describes it.
	const addRow = draft ? undefined : rowAdder;

	useDraftTypeRow(draft, leadingEntry?.editor);
	const rows = entries.filter(entry => entry !== leadingEntry);
	// The label a card is titled by is shown in the size of a title; a nested card titles no row.
	const titlePredicate = nested ? undefined : getLabelPredicateOf(cardBody.predicates, labelPredicates);
	const listRef = useRef<HTMLDivElement>(null);
	const { reorderOf, listDrop } = useRowReorder(rows, listRef);
	const [commentRequest, setCommentRequest] = useState<{ key: string; count: number }>();
	const [endCommentAsked, setEndCommentAsked] = useState(false);
	const insertOrigin = useRef<HTMLElement | null>(null);
	const addPropertyActions = useAddPropertyActions(cardBody, dataService.version);
	// The title bar of a card of the list holds the row of the types, which waits for it to be drawn.
	const slot = useTypeRowSlot();
	const typeRowSlot = nested ? undefined : slot;
	const typeRowSlotRef = useMemo(() => ({ current: typeRowSlot ?? null }), [typeRowSlot]);

	usePlaceholderFocus(listRef, entries, labelPredicates);

	const insertProperty = (position: PropertyPosition | undefined, text = ''): void => {
		const editor = addRow?.(position);

		insertOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

		if (editor && text !== '') {
			editor.inputPredicate(text);
		}

		setFocusedRowId(editor?.id);
	};

	// A row given up with Escape returns the focus to where it was asked for, else to Add property.
	const cancelInsert = (): void => {
		const origin = insertOrigin.current;

		insertOrigin.current = null;

		if (origin?.isConnected) {
			origin.focus();
		} else if (listRef.current) {
			getAddPropertyFieldOf(listRef.current)?.focus();
		}
	};

	const askComment = (entry: StatementRowEntry): void => {
		setCommentRequest(current => ({ key: entry.key, count: (current?.count ?? 0) + 1 }));
	};

	// A row for a new statement turned into a comment gives way to the comment of the row below it,
	// or to the comment at the end of the card.
	const askCommentBelow = (entry: StatementRowEntry): void => {
		const below = rows.slice(rows.indexOf(entry) + 1).find(candidate => _writtenPredicateOf(candidate) !== undefined);

		if (below) {
			askComment(below);
		} else {
			setEndCommentAsked(true);
		}
	};

	/**
	 * Insert a row for a new property above or below a row; below the leading row, it goes first.
	 * @param entry The row, or `undefined` for the leading row where it has no entry yet.
	 * @param placement Where the new row goes.
	 */
	const insertBeside = (entry: StatementRowEntry | undefined, placement: 'above' | 'below'): void => {
		const index = entry ? rows.indexOf(entry) : -1;

		insertProperty(_positionAt(rows, placement === 'above' && index >= 0 ? index : index + 1));
	};

	const runCommand = (command: FormEditorCommand, target: Element): boolean => {
		const list = listRef.current;

		if (!list) {
			return false;
		}

		return (depth === 0 && _runFocusCommand(command, target, list)) || _runListCommand(command, target, list, addRow ? () => insertProperty(undefined) : undefined);
	};

	useFormEditorCommand(listRef, runCommand);
	useFormEditorCommand(typeRowSlotRef, runCommand);

	const rowOf = (entry: StatementRowEntry | undefined, rowHeader?: RowHeader): React.JSX.Element => (
		<StatementRow
			key={entry?.key ?? 'leading'}
			commentRequest={entry && commentRequest?.key === entry.key ? commentRequest.count : undefined}
			onTypeComment={entry?.editor?.isNew && !rowHeader ? () => askCommentBelow(entry) : undefined}
			onInsert={addRow && !entry?.editor?.isNew ? placement => insertBeside(entry === leadingEntry ? undefined : entry, placement) : undefined}
			onInsertCancelled={cancelInsert}
			placeholder={entry?.placeholder}
			onDismiss={entry?.placeholder && entry.editor && dismiss ? () => dismiss(entry.editor!) : undefined}
			property={entry?.property}
			editor={entry?.editor}
			inferredValues={entry?.inferredValues}
			services={services}
			autoFocus={entry?.editor !== undefined && entry.editor.id === focusedRowId}
			header={rowHeader}
			titled={titlePredicate !== undefined && entry?.property?.predicate.term.equals(titlePredicate) === true}
			reorder={entry && !rowHeader ? reorderOf(entry) : undefined}
			dataService={dataService}
			depth={depth}
			visited={visited}
		/>
	);

	return (
		<div ref={listRef} className={`statement-list${editable ? ' is-editable' : ''}`} {...listDrop}>
			{typeRowSlot === undefined && rowOf(leadingEntry, TYPES_HEADER)}
			{typeRowSlot && createPortal(rowOf(leadingEntry, TITLE_BAR_TYPES_HEADER), typeRowSlot)}
			{rows.map(entry => rowOf(entry))}
			{(cardBody.endComments || endCommentAsked) && (
				<CommentLine className="statement-end-comment">
					<CommentField
						className="statement-comment"
						label="Comment at the end"
						lines={cardBody.endComments ?? []}
						target={getCommentTarget({ kind: 'end', subject: cardBody.subject })}
						subject={cardBody.subject}
						card={visited[0] ?? cardBody.subject}
						version={dataService.version}
						autoFocus={endCommentAsked}
						onLeave={endCommentAsked ? () => setEndCommentAsked(false) : undefined}
					/>
				</CommentLine>
			)}
			{addRow && <AddPropertyRow onAddProperty={text => insertProperty(undefined, text)} onTypeComment={() => setEndCommentAsked(true)} actions={addPropertyActions} />}
		</div>
	);
}

/**
 * Act on a command of the form editor run in a list of statements where none of its rows took it:
 * the keys of an insert add a property from the Add property row, and Alt+Enter from a comment
 * that ends the list too.
 * @param command The command.
 * @param target The element that had the focus.
 * @param list The element of the list.
 * @param append Adds a row for a new property at the end, where the list takes one.
 * @returns Whether the list acted on the command.
 */
function _runListCommand(command: FormEditorCommand, target: Element, list: HTMLElement, append: (() => void) | undefined): boolean {
	const fromEndComment = command === 'insertPropertyAfterField' && target.closest('.statement-end-comment')?.parentElement === list;
	const fromAddRow = target === getAddPropertyFieldOf(list) && (command === 'insertBelow' || command === 'insertAbove' || command === 'insertPropertyAfterField');

	if (!fromEndComment && !fromAddRow) {
		return false;
	}

	append?.();

	return append !== undefined;
}

/**
 * Move the focus through the list of a card, where it is not nested: Ctrl+↑ and Ctrl+↓ to the
 * previous or the next field of the column, nested or not, in the order the fields are read;
 * Ctrl+Shift+↑ and Ctrl+Shift+↓ out of the nested card the focus is in, to the field before or
 * after it; Ctrl+← and Ctrl+→ between the predicate and the values of a row.
 * @param command The command.
 * @param target The element with the focus.
 * @param list The element of the list.
 * @returns Whether the command moved the focus; a move past the first or the last field of the card,
 * or out of the type of the card, is left to the card and the list of the cards. Ctrl+Shift+↑ and
 * Ctrl+Shift+↓ keep the focus where there is nowhere to go.
 */
function _runFocusCommand(command: FormEditorCommand, target: Element, list: HTMLElement): boolean {
	switch (command) {
		case 'focusPreviousRow':
		case 'focusNextRow':
			return moveFocusInReadingOrder(list, target, command === 'focusNextRow' ? 1 : -1);
		case 'focusBeforeNestedCard':
		case 'focusAfterNestedCard':
			leaveNestedCard(list, target, command === 'focusAfterNestedCard' ? 1 : -1);
			return true;
		case 'focusPreviousCell':
		case 'focusNextCell':
			return moveFocusAcrossRow(list, target, command === 'focusNextCell' ? 1 : -1);
		default:
			return false;
	}
}

/**
 * Where a property inserted above a row is written: before the first row from there on that the
 * document writes, else after the last one before it, else after the others.
 * @param rows The rows.
 * @param index The index of the row the property is inserted above; the end of the rows for an
 * index past them.
 * @returns The position, or `undefined` where no row is written.
 */
function _positionAt(rows: readonly StatementRowEntry[], index: number): PropertyPosition | undefined {
	const next = rows.slice(index).map(_writtenPredicateOf).find(predicate => predicate !== undefined);

	if (next) {
		return { target: next, placement: 'before' };
	}

	const previous = rows.slice(0, index).map(_writtenPredicateOf).filter(predicate => predicate !== undefined).pop();

	return previous ? { target: previous, placement: 'after' } : undefined;
}

/**
 * The predicate of a row whose statement the document writes.
 * @param entry The row.
 * @returns The IRI of the predicate, or `undefined` for a row of a new statement or of values the
 * reasoner infers only.
 */
function _writtenPredicateOf(entry: StatementRowEntry): string | undefined {
	const property = entry.property;

	return property && property.predicate.term.termType === 'NamedNode' && property.values.some(value => !value.inferred) ? property.predicate.term.value : undefined;
}

/**
 * The row that leads the rows: the one the rows mark, or where the rows only read, the property of
 * the most preferred leading predicate the resource has.
 * @param entries The rows.
 * @param leadingRow The leading predicates.
 * @returns The row, or `undefined` when the resource has none of the leading predicates.
 */
function _leadingEntryOf(entries: readonly StatementRowEntry[], leadingRow: LeadingRow): StatementRowEntry | undefined {
	const marked = entries.find(entry => entry.isLeading);

	if (marked) {
		return marked;
	}

	const predicateOf = (entry: StatementRowEntry): string | undefined => entry.property?.predicate.term.termType === 'NamedNode' ? entry.property.predicate.term.value : undefined;
	const predicate = leadingRow.predicates.find(candidate => entries.some(entry => predicateOf(entry) === candidate));

	return predicate ? entries.find(entry => predicateOf(entry) === predicate) : undefined;
}

