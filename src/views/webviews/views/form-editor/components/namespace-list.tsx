import { useEffect, useMemo, useRef, useState } from 'react';
import { EditOperation } from '@src/services/editing/edit-operation';
import { ObjectListChange } from '@src/views/webviews/components/object-list-change';
import { ObjectListEditor, ObjectListEditorField } from '@src/views/webviews/components/object-list-editor';
import { NamespaceData } from '../form-editor-model';
import { FormEditorCommand } from '../form-editor-command';
import { DocumentSubject } from '../hooks/use-form-blocks';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { IEditingController } from '../state/editing-controller.interface';
import { OperationWriter } from '../state/operation-writer';
import { focusSelectedViewTab } from './document-header-focus';
import { getEditProblemMessage } from './edit-problem-message';
import { RowError } from './row-error';

/**
 * The fields of a row of the list, in the order Ctrl+← and Ctrl+→ walk them; the headings of the
 * columns carry the classes of the fields too.
 */
const CELL_SELECTOR = '.object-list-item .namespace-cell';

/**
 * The rows of the list, the row adding a prefix included.
 */
const ROW_SELECTOR = '.object-list-item';

/**
 * The columns of the list: the prefix, written without its colon, and the namespace IRI.
 */
const FIELDS: readonly ObjectListEditorField[] = [
	{ key: 'prefix', label: 'Prefix', placeholder: 'ex', itemPlaceholder: 'empty prefix', className: 'namespace-cell namespace-prefix col-prefix' },
	{ key: 'iri', label: 'Namespace IRI', placeholder: 'https://example.org/', className: 'namespace-cell namespace-iri' }
];

/**
 * Why an edit of a row was not made, shown under the row.
 */
interface RowProblem {
	/**
	 * The place of the row; the row adding a prefix comes after the last.
	 */
	index: number;

	/**
	 * The explanation.
	 */
	message: string;
}

/**
 * Properties of the {@link NamespaceList} component.
 */
export interface NamespaceListProps {
	/**
	 * The prefixes the document declares, in the order of the file.
	 */
	namespaces: readonly NamespaceData[];

	/**
	 * Writes the changes to the document; without it, the list only reads.
	 */
	editing?: IEditingController;

	/**
	 * The document version the namespaces belong to.
	 */
	version: number;
}

/**
 * The view of the Namespaces tab: the prefixes the document declares, in the order of the file, in
 * the list editor the settings edit their prefixes in. A changed prefix renames it wherever the
 * document writes it, a changed IRI rewrites the declaration only, a dragged row moves the line of
 * its declaration, the remove button removes a prefix no name is written with, and the last row
 * declares a new one. Why the document refused a change shows under the row. Ctrl+↑ and Ctrl+↓ go
 * from row to row, from the first row back to the tabs, and Ctrl+← and Ctrl+→ from field to field.
 * @param props The prefixes and how they are written.
 * @returns The list.
 */
export function NamespaceList({ namespaces, editing, version }: NamespaceListProps): React.JSX.Element {
	const listRef = useRef<HTMLDivElement>(null);
	const [problem, setProblem] = useState<RowProblem>();
	const items = useMemo(() => namespaces.map(namespace => ({ prefix: namespace.prefix, iri: namespace.iri })), [namespaces]);

	useFormEditorCommand(listRef, (command, target) => _runCommand(command, target, listRef.current));

	// A refusal is shown until the namespaces change.
	useEffect(() => setProblem(undefined), [namespaces]);

	const handleChange = (_items: Record<string, string>[], change: ObjectListChange): void => {
		const operation = _operationOf(namespaces, change);
		const index = _rowOf(namespaces, change);

		if (!editing || !operation) {
			return;
		}

		setProblem(undefined);

		editing.requestWrite(new OperationWriter(DocumentSubject, version, [operation], outcome => {
			if (!outcome.ok) {
				setProblem({ index, message: getEditProblemMessage(outcome.problem) });
			}
		}));
	};

	if (namespaces.length === 0 && !editing) {
		return <p className="namespace-list-empty">The document declares no prefixes.</p>;
	}

	return (
		<div ref={listRef} className="namespace-list" aria-label="Namespaces">
			<ObjectListEditor
				items={items}
				fields={FIELDS}
				commitOn="change"
				readOnly={!editing}
				canAdd={item => item.iri.trim().length > 0}
				onChange={handleChange}
				renderItemFooter={index => problem?.index === index && <RowError message={problem.message} onDismiss={() => setProblem(undefined)} />}
			/>
		</div>
	);
}

/**
 * Put the focus on the first field of the list in a view, as Ctrl+↓ from the tabs goes into it.
 * @param panel The panel that shows the list.
 * @returns Whether a field took the focus.
 */
export function focusFirstNamespace(panel: Element | null): boolean {
	const cell = panel?.querySelector<HTMLElement>(`.namespace-list ${CELL_SELECTOR}`);

	cell?.focus();

	return cell !== null && cell !== undefined;
}

/**
 * The operation that carries out a change of the list.
 * @param namespaces The prefixes as the document declares them.
 * @param change The change.
 * @returns The operation, or `undefined` for a change that changes nothing.
 */
function _operationOf(namespaces: readonly NamespaceData[], change: ObjectListChange): EditOperation | undefined {
	switch (change.kind) {
		case 'edit': {
			const prefix = namespaces[change.index].prefix;

			return change.key === 'prefix'
				? { op: 'renamePrefix', prefix, newPrefix: _prefixOf(change.value) }
				: { op: 'setNamespace', prefix, namespace: change.value.trim() };
		}
		case 'add':
			return { op: 'declarePrefix', prefix: _prefixOf(change.item.prefix), namespace: change.item.iri.trim() };
		case 'remove':
			return { op: 'removePrefix', prefix: namespaces[change.index].prefix };
		case 'move':
			return {
				op: 'movePrefix',
				prefix: namespaces[change.from].prefix,
				target: namespaces[change.to].prefix,
				placement: change.to < change.from ? 'before' : 'after'
			};
	}
}

/**
 * The row a refusal of a change is shown under: the row changed, or the row that adds a prefix.
 * @param namespaces The prefixes as the document declares them.
 * @param change The change.
 * @returns The place of the row.
 */
function _rowOf(namespaces: readonly NamespaceData[], change: ObjectListChange): number {
	switch (change.kind) {
		case 'add':
			return namespaces.length;
		case 'move':
			return change.from;
		default:
			return change.index;
	}
}

/**
 * The prefix typed into a field, which may end in the colon it is written with.
 * @param text The text of the field.
 * @returns The prefix, without the colon.
 */
function _prefixOf(text: string): string {
	return text.trim().replace(/:$/, '');
}

/**
 * Act on a command run in the list: move the focus from row to row and from field to field.
 * @param command The command.
 * @param target The element with the focus.
 * @param list The list.
 * @returns Whether the list acted on the command.
 */
function _runCommand(command: FormEditorCommand, target: Element, list: HTMLElement | null): boolean {
	const cell = target.closest<HTMLElement>(CELL_SELECTOR);
	const row = cell?.closest(ROW_SELECTOR);

	if (!cell || !row || !list) {
		return false;
	}

	const column = Array.from(row.querySelectorAll(CELL_SELECTOR)).indexOf(cell);

	switch (command) {
		case 'focusPreviousRow':
		case 'focusNextRow':
			return _focusRow(list, row, command === 'focusNextRow' ? 1 : -1, column);
		case 'focusPreviousCell':
		case 'focusNextCell':
			return _focusCell(row, column + (command === 'focusNextCell' ? 1 : -1));
		default:
			return false;
	}
}

/**
 * Put the focus on the same field of the row before or after a row; before the first row, on the
 * tabs of the header.
 * @param list The list.
 * @param row The row with the focus.
 * @param step The direction.
 * @param column The field of the row with the focus.
 * @returns `true`: the list takes the command, also after its last row.
 */
function _focusRow(list: HTMLElement, row: Element, step: 1 | -1, column: number): boolean {
	const rows = Array.from(list.querySelectorAll(ROW_SELECTOR));
	const next = rows[rows.indexOf(row) + step];

	if (next) {
		_focusCell(next, column);
	} else if (step < 0) {
		focusSelectedViewTab(list.closest('.form-editor-scroll'));
	}

	return true;
}

/**
 * Put the focus on a field of a row; where the row has no such field, the focus stays where it is.
 * @param row The row.
 * @param column The place of the field in the row.
 * @returns `true`: the list takes the command either way.
 */
function _focusCell(row: Element, column: number): boolean {
	const cell = row.querySelectorAll<HTMLElement>(CELL_SELECTOR)[column];

	cell?.focus();

	return true;
}
