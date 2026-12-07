import { BlankNode, NamedNode } from '@rdfjs/types';
import { RDF } from '@faubulous/mentor-rdf/ontologies';
import { ReactNode, useRef, useState } from 'react';
import { PinnedProperty, ResourceCardBodyData, TermData } from '../form-editor-model';
import { useNestedCollapse } from '../hooks/use-nested-collapse';
import { useNestedHeaderKeys } from '../hooks/use-nested-header-keys';
import { useRowReorder } from '../hooks/use-row-reorder';
import { useStatementRows } from '../hooks/use-statement-rows';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { FormEditorCommand } from '../form-editor-command';
import { useStatementServices } from '../hooks/use-statement-services';
import { useDraftTypeRow } from '../hooks/use-draft-type-row';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { usePinnedProperties } from '../state/pinned-properties-context';
import { useFormEditorContext } from '../state/form-editor-context';
import { LeadingRow, StatementRowEntry } from '../state/statement-rows';
import { PropertyPosition } from '../state/property-position';
import { getCommentTarget } from '../state/comment-editor';
import { useResourceCardDraft } from '../state/resource-card-draft-context';
import { CommentField } from './comment-field';
import { CommentLine } from './comment-line';
import { AddPropertyRow } from './add-property-row';
import { leaveNestedCard, moveFocusAcrossRow, moveFocusInReadingOrder } from './focus-stops';
import { getAddPropertyFieldOf } from './row-focus';
import { RowHeader, StatementRow } from './statement-row';
import { getLabelPredicateOf, getTermLabel } from '@src/services/resource/term-labels';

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

	/**
	 * The comment written at the head of a blank node, which the header of its nested card shows.
	 */
	caption?: ReactNode;

	/**
	 * Whether the row of the label the card is titled by shows the label in the size of a title, as
	 * it does in a card of the list; the header of the form, whose title stands above its rows,
	 * shows it as any row. A nested card titles no row.
	 */
	titlesLabel?: boolean;
}

/**
 * The type leads the rows of every card, written `a` while the resource has none.
 */
const TYPE_ROW: LeadingRow = { predicates: [RDF.type], predicateText: 'a' };

/**
 * The statements of a card as rows, the pinned properties first in the order they are pinned and
 * the others in document order, each with the comment lines written above it, and the comment
 * lines written after the last of them. Where the document can be written, the rows are edited in
 * place, except those whose values cannot all be kept by their place, which only read, and the
 * property actions row ends the card. It and the menu and the keys of a row insert a row for a new
 * statement, at the end or above or below the row, with the focus in its predicate; the row closes
 * again when it is left with nothing typed, and Escape gives it up and returns the focus to where it
 * was asked for. The row of the label a card of the list is titled by shows it in the size of a
 * title. The types of the resource lead the rows as the row of `type`, asking to choose one while
 * there is none; in the nested card of a blank node that row is its header, with a chevron that
 * collapses the card to the header, which then names the other properties, and the comments of the
 * node. The ⋮ menu of a row pins its property and removes it, and its grip
 * moves it among the other rows. The title bar of the card collapses and expands the nested cards
 * all at once. Ctrl+↑ and Ctrl+↓ move the focus between the rows, in the same column, and past the
 * last row to the property actions row.
 * @param props The resource and where the list stands.
 * @returns The rows.
 */
export function StatementList({ cardBody, stale = false, dataService, depth, visited, caption, titlesLabel = true }: StatementListProps): React.JSX.Element {
	const { editing, readOnly, labelPredicates = [] } = useFormEditorContext();
	const { pins } = usePinnedProperties();
	const editable = !readOnly && editing !== undefined;
	const nested = depth > 0;
	const services = useStatementServices(cardBody, editable);
	const draft = useResourceCardDraft();
	const { entries, addRow: rowAdder } = useStatementRows({
		cardBody,
		card: visited[0] ?? cardBody.subject,
		leadingRow: TYPE_ROW,
		version: dataService.version,
		stale,
		editing: editable ? editing : undefined,
		services
	});
	const [focusedRowId, setFocusedRowId] = useState<number>();
	const collapsed = useNestedCollapse(nested);
	const leadingEntry = _leadingEntryOf(entries, TYPE_ROW);
	// A draft takes no other property until its type describes it.
	const addRow = draft ? undefined : rowAdder;

	useDraftTypeRow(draft, leadingEntry?.editor);
	const written = entries.filter(entry => entry !== leadingEntry);
	const rows = _pinnedFirst(written, pins);
	// A collapsed nested card names its properties as the document writes them.
	const header: RowHeader = nested
		? { kind: 'type', collapsed: collapsed.value, summary: _summaryOf(written), pinned: _pinnedOf(written, pins), caption, onToggle: collapsed.toggle }
		: { kind: 'types' };
	// The label a card of the list is titled by is shown in the size of a title.
	const titlePredicate = nested || !titlesLabel ? undefined : getLabelPredicateOf(cardBody.predicates, labelPredicates);
	const listRef = useRef<HTMLDivElement>(null);
	const { reorderOf, listDrop } = useRowReorder(rows, listRef);
	const [commentRequest, setCommentRequest] = useState<{ key: string; count: number }>();
	const [endCommentAsked, setEndCommentAsked] = useState(false);
	const insertOrigin = useRef<HTMLElement | null>(null);
	const runHeaderCommand = useNestedHeaderKeys(listRef, collapsed);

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

	useFormEditorCommand(listRef, (command: FormEditorCommand, target: Element): boolean => {
		const list = listRef.current;

		if (!list) {
			return false;
		}

		return (nested && runHeaderCommand(command, target)) || (depth === 0 && _runFocusCommand(command, target, list)) || _runListCommand(command, target, list, addRow ? () => insertProperty(undefined) : undefined);
	});

	const rowOf = (entry: StatementRowEntry | undefined, rowHeader?: RowHeader): React.JSX.Element => (
		<StatementRow
			key={entry?.key ?? 'leading'}
			commentRequest={entry && commentRequest?.key === entry.key ? commentRequest.count : undefined}
			onTypeComment={entry?.editor?.isNew && !rowHeader ? () => askCommentBelow(entry) : undefined}
			onInsert={addRow && !entry?.editor?.isNew ? placement => insertBeside(entry === leadingEntry ? undefined : entry, placement) : undefined}
			onInsertCancelled={cancelInsert}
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
		<div ref={listRef} className={`statement-list${editable ? ' is-editable' : ''}${collapsed.value ? ' is-collapsed' : ''}`} {...listDrop}>
			{rowOf(leadingEntry, header)}
			{!collapsed.value && rows.map(entry => rowOf(entry))}
			{!collapsed.value && (cardBody.endComments || endCommentAsked) && (
				<CommentLine className="statement-end-comment">
					<CommentField
						className="statement-comment"
						label="Comment at the end"
						lines={cardBody.endComments ?? []}
						removable
						target={getCommentTarget({ kind: 'end', subject: cardBody.subject })}
						subject={cardBody.subject}
						card={visited[0] ?? cardBody.subject}
						version={dataService.version}
						autoFocus={endCommentAsked}
						onLeave={endCommentAsked ? () => setEndCommentAsked(false) : undefined}
					/>
				</CommentLine>
			)}
			{!collapsed.value && addRow && <AddPropertyRow onAddProperty={text => insertProperty(undefined, text)} onTypeComment={() => setEndCommentAsked(true)} />}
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
	const fromAddRow = target === getAddPropertyFieldOf(list) && (command === 'insertPropertyBelow' || command === 'insertPropertyAbove' || command === 'insertPropertyAfterField');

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
 * The rows with the pinned properties first, in the order they are pinned, and the others after
 * them in the order they come; a row for a new statement keeps its place among the others.
 * @param rows The rows.
 * @param pins The pins of the resource.
 * @returns The rows in the order they are shown.
 */
function _pinnedFirst(rows: readonly StatementRowEntry[], pins: readonly PinnedProperty[]): StatementRowEntry[] {
	const rankOf = (entry: StatementRowEntry): number => {
		const predicate = entry.property?.predicate.term;
		const rank = predicate ? pins.findIndex(pin => pin.predicate.equals(predicate)) : -1;

		return rank < 0 ? pins.length : rank;
	};

	return rows.map((entry, index) => ({ entry, index, rank: rankOf(entry) }))
		.sort((a, b) => a.rank - b.rank || a.index - b.index)
		.map(({ entry }) => entry);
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

/**
 * The pinned properties a nested card has, with their values by their labels, which its collapsed
 * header shows.
 * @param rows The rows of the card other than its type.
 * @param pins The pins of the node.
 * @returns The properties, in the order of the rows, as the document has them.
 */
function _pinnedOf(rows: readonly StatementRowEntry[], pins: readonly PinnedProperty[]): { label: string; text: string }[] {
	return rows.flatMap(entry => {
		const property = entry.property;
		const values = [...property?.values ?? [], ...entry.inferredValues ?? []];

		if (!property || values.length === 0 || !pins.some(pin => property.predicate.term.equals(pin.predicate))) {
			return [];
		}

		return [{ label: getTermLabel(property.predicate), text: values.map(_valueTextOf).join(', ') }];
	});
}

/**
 * The text a value stands for in the header of a collapsed nested card.
 * @param view The value.
 * @returns The text.
 */
function _valueTextOf(view: TermData): string {
	if (view.term.termType === 'Literal') {
		return view.term.value;
	}

	return view.nested || view.collection ? '[…]' : getTermLabel(view);
}

/**
 * Name the properties a collapsed nested card leaves out.
 * @param rows The rows of the card other than its type.
 * @returns Their predicates, by their labels.
 */
function _summaryOf(rows: readonly StatementRowEntry[]): string {
	return rows.flatMap(entry => entry.property ? [getTermLabel(entry.property.predicate)] : []).join(', ');
}
