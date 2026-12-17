import { BlankNode, NamedNode } from '@rdfjs/types';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { getTermLabel } from '@src/services/resource/term-labels';
import { PredicateData, ResourceCardBodyData } from '../form-editor-model';
import { IEditingController } from '../state/editing-controller.interface';
import { StatementRowEditor } from '../state/statement-row-editor';
import { PropertyGroups } from '../state/property-groups';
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
	 * The groups the rows are sorted into; in document order without.
	 */
	groups?: PropertyGroups;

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
}

/**
 * The rows of a card, sorted into its groups: where the card can be written, the rows of
 * {@link StatementRows}, which keep their editors across renders and are written through the
 * editing controller; otherwise a row per property that only reads. Writes that waited for the data of the card go out once it
 * rendered.
 * @param options What the rows are made from.
 * @returns The rows in the order they are shown, and the means to open a row for a new statement.
 */
export function useStatementRows({ cardBody, card, leadingRow, groups, version, stale, editing, services }: StatementRowsOptions): StatementRowsResult {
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
			const readOnly = cardBody.predicates.map((property, index) => ({ key: `read-${index}`, property }));

			return groups?.sort(readOnly, entry => entry.property.predicate.term.termType === 'NamedNode' ? entry.property.predicate.term.value : undefined) ?? readOnly;
		}

		return rows.reconcile({ subject: cardBody.subject, card, properties: cardBody.predicates, version, stale, reader: services.reader, predicateTextOf: property => _predicateText(property, services), groups });
		// The revision tells that rows opened or went outside of a render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [rows, cardBody, card, version, stale, services, revision, groups]);

	const addRow = useMemo(() => rows ? (position?: PropertyPosition) => rows.addRow(position) : undefined, [rows]);

	useEffect(() => editing?.flush());

	return { entries, addRow };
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
