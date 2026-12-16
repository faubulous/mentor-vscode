import { BlankNode, NamedNode } from '@rdfjs/types';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { getTermLabel } from '@src/services/resource/term-labels';
import { PlaceholderRowData, PredicateData, ResourceCardBodyData } from '../form-editor-model';
import { IEditingController } from '../state/editing-controller.interface';
import { StatementRowEditor } from '../state/statement-row-editor';
import { PropertyPosition } from '../state/property-position';
import { LeadingRow, StatementRowEntry, StatementRows } from '../state/statement-rows';
import { StatementServices } from './use-statement-services';

/**
 * What the rows of a card are made from.
 */
export interface StatementRowsOptions {
	/**
	 * The resource of the rows.
	 */
	cardBody: ResourceCardBodyData;

	/**
	 * The resource of the card of the list that shows the rows: the resource itself, or the card a
	 * nested blank node is shown in.
	 */
	card: NamedNode | BlankNode;

	/**
	 * The row that leads the rows, as the label of a card of the list or the type of a nested card.
	 */
	leadingRow?: LeadingRow;

	/**
	 * The document version the statements belong to.
	 */
	version: number;

	/**
	 * Whether the statements belong to an earlier version while the current one loads.
	 */
	stale: boolean;

	/**
	 * Writes the rows; absent where the card only reads.
	 */
	editing?: IEditingController;

	/**
	 * Reads what is typed and names the terms; absent where the card only reads.
	 */
	services?: StatementServices;

	/**
	 * The placeholder rows the card offers, as the card of a resource the form created does.
	 */
	placeholderRows?: readonly PlaceholderRowData[];
}

/**
 * The rows of a card and the means to open a row for a new statement.
 */
export interface StatementRowsResult {
	/**
	 * The rows in the order they are shown.
	 */
	entries: readonly StatementRowEntry[];

	/**
	 * Open a row for a new statement next to the row of another predicate, or after the others, or
	 * find the open one; absent where the card only reads.
	 */
	addRow?: (position?: PropertyPosition) => StatementRowEditor | undefined;

	/**
	 * Dismiss a placeholder row; absent where the card only reads.
	 */
	dismiss?: (row: StatementRowEditor) => void;
}

/**
 * The rows of a card: where the card can be written, the rows of {@link StatementRows}, which
 * keep their editors across renders and are written through the editing controller, with the
 * placeholder rows the card offers after the rows of its properties; otherwise a
 * row per property that only reads. Writes that waited for the data of the card go out once it
 * rendered.
 * @param options What the rows are made from.
 * @returns The rows in the order they are shown, and the means to open a row for a new statement.
 */
export function useStatementRows({ cardBody, card, leadingRow, version, stale, editing, services, placeholderRows }: StatementRowsOptions): StatementRowsResult {
	const edited = services !== undefined;
	const leadingKey = leadingRow ? [leadingRow.predicateText, ...leadingRow.predicates].join(' ') : '';

	// A list shows one resource throughout: the cards are keyed by it. The rows start over when the
	// predicates that lead them change, as when the label predicates are configured anew.
	const rows = useMemo(
		() => editing && edited ? new StatementRows(editing, { leadingRow }) : undefined,
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[editing, edited, leadingKey]
	);
	const subscribe = useCallback((listener: () => void) => rows?.subscribe(listener) ?? (() => undefined), [rows]);
	const revision = useSyncExternalStore(subscribe, () => rows?.revision ?? 0);

	const entries = useMemo(() => {
		if (!rows || !services) {
			return cardBody.predicates.map((property, index) => ({ key: `read-${index}`, property }));
		}

		return rows.reconcile({ subject: cardBody.subject, card, properties: cardBody.predicates, version, stale, reader: services.reader, predicateTextOf: property => _predicateText(property, services), placeholderRows });
		// The revision tells that rows opened or went outside of a render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [rows, cardBody, card, version, stale, services, revision, placeholderRows]);

	const addRow = useMemo(() => rows ? (position?: PropertyPosition) => rows.addRow(position) : undefined, [rows]);
	const dismiss = useMemo(() => rows ? (row: StatementRowEditor) => rows.dismiss(row) : undefined, [rows]);

	useEffect(() => editing?.flush());

	return { entries, addRow, dismiss };
}

/**
 * The text the predicate field of a property starts with: the label the row shows for the
 * predicate, so a readable label is never replaced by a prefixed name; left as it is, the text keeps
 * the predicate.
 * @param property The property.
 * @param services Gives the predicate its label.
 * @returns The text.
 */
function _predicateText(property: PredicateData, services: StatementServices): string {
	const view = services.resolver.viewOf(property.predicate.term);

	return getTermLabel(view.label ? view : property.predicate);
}
