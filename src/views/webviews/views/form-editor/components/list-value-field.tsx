import { FocusEvent, useState } from 'react';
import { StatementValue } from '@src/services/editing/statement-value';
import { getTermLabel } from '@src/services/resource/term-labels';
import { getValueMenuActions, ValueMenuTools } from '../state/value-menu-actions';
import { useFormEditorContext } from '../state/form-editor-context';
import { TermData } from '../form-editor-model';
import { ListItemValue, RowValue } from '../state/row-value';
import { EditedRow } from './edited-row';
import { NestedResourceCard } from './nested-resource-card';
import { ResourceValues } from './resource-values';
import { StatementRowContext } from './statement-row-context';

/**
 * Properties of the {@link ListValueField} component.
 */
export interface ListValueFieldProps extends StatementRowContext {
	/**
	 * The list as the row edits it.
	 */
	value: RowValue;

	/**
	 * The view the list is shown with.
	 */
	view: TermData;

	/**
	 * The index of the list among the values of its row.
	 */
	index: number;

	/**
	 * The row the list belongs to.
	 */
	edited: EditedRow;
}

/**
 * A list of an edited row as a box of its items, edited as the resources of a row are: the items as
 * pills, a blank node item as its nested card on a line of its own, and the input, which offers the
 * resources of the workspace and takes a typed prefixed name or IRI. The box works as a text input
 * whose characters are the items, as {@link ResourceValues} tells: a new item goes in where the
 * caret stands, a selection of items is removed or moved at once, and a double click on a pill
 * edits the item in place, its label in the input, which leaving the box takes where its text
 * names another resource and gives up otherwise. A pill is dragged and a nested card removed by its
 * menu as well. Every change writes the list anew in its place at once, its written items kept as
 * the document writes them.
 * @param props The list and its row.
 * @returns The box.
 */
export function ListValueField({ value, view, index, edited, ...context }: ListValueFieldProps): React.JSX.Element {
	const [pendingText, setPendingText] = useState('');
	const [editing, setEditing] = useState<number>();
	const { editor, services } = edited;
	const { onRevealOffset, onGoToDefinition } = useFormEditorContext();
	const menuTools: ValueMenuTools = { version: editor.version, onRevealOffset, onGoToDefinition };
	const items = getListItemsOf(value, view);
	const views = items.map(item => item.kind === 'written' ? item.view : services.resolver.viewOf(item.term));
	// The item edited in place is left out where the text taken goes in.
	const kept = editing === undefined ? items : items.filter((_, position) => position !== editing);

	const write = (next: readonly ListItemValue[]): void => editor.setListItems(index, next);
	const without = (positions: readonly number[]): ListItemValue[] => items.filter((_, other) => !positions.includes(other));

	const endEdit = (): void => {
		setPendingText('');
		setEditing(undefined);
	};

	// The label of an item edited in place, left as it is, keeps the item.
	const unchanged = editing !== undefined && pendingText === getTermLabel(views[editing]);

	const create = (at: number): void => {
		if (unchanged) {
			endEdit();

			return;
		}

		const reading = pendingText.trim() === '' ? undefined : services.reader.readResourceText(pendingText);

		if (reading?.term) {
			write(_withItemAt(kept, at, { kind: 'term', term: reading.term }));
			endEdit();
		} else if (!reading && editing !== undefined) {
			// The emptied text of an item edited in place removes the item.
			write(kept);
			endEdit();
		}
	};

	const edit = (position: number): void => {
		const term = views[position].term;

		if (term.termType === 'NamedNode') {
			setEditing(position);
			setPendingText(getTermLabel(views[position]));
		}
	};

	// Leaving the box takes the text of an item edited in place where it names a resource, and keeps the item otherwise.
	const leave = (event: FocusEvent<HTMLSpanElement>): void => {
		if (editing !== undefined && !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
			const reading = unchanged ? undefined : services.reader.readResourceText(pendingText);

			if (reading?.term) {
				write(_withItemAt(kept, editing, { kind: 'term', term: reading.term }));
			}

			endEdit();
		}
	};

	// Pasted IRIs and literals go in as items where the caret stands; text that states anything else goes into the input.
	const pasteItems = async (text: string, at: number): Promise<void> => {
		const values = await services.clipboard?.readPasted(text);
		const pasted = values?.flatMap(value => value.kind === 'term' && value.term.termType !== 'BlankNode' ? [value.term] : []);

		if (values && pasted && pasted.length === values.length) {
			write([...items.slice(0, at), ...pasted.map((term): ListItemValue => ({ kind: 'term', term })), ...items.slice(at)]);
		} else {
			setPendingText(text);
		}
	};

	return (
		<span className="list-value-field" onBlur={leave}>
			<ResourceValues
				resources={views.map((item, position) => ({ view: item, index: position }))}
				targetType="resource"
				pendingText={pendingText}
				placeholder=""
				listItems
				onPendingInput={text => setPendingText(text)}
				onPick={(option, at) => {
					editor.pickListItem(index, kept, option, at);
					endEdit();
				}}
				onCreate={create}
				onRemove={positions => write(without(positions))}
				editing={editing}
				onEdit={edit}
				onCancelEdit={endEdit}
				onMove={(from, to) => write(_movedItems(items, from, to))}
				onCopy={services.clipboard ? positions => services.clipboard?.copy(_copiedItemsOf(items, positions), editor.version) : undefined}
				onPaste={services.clipboard ? (text, at) => void pasteItems(text, at) : undefined}
				valueActionsOf={position => getValueMenuActions(views[position], menuTools)}
				renderBlock={(item, position) => item.nested && (
					<NestedResourceCard
						nested={item.nested}
						dataService={context.dataService}
						depth={context.depth + 1}
						visited={context.visited}
						actions={{
							revealInEditor: getValueMenuActions(item, menuTools).revealInEditor,
							copy: services.clipboard ? () => services.clipboard?.copy(_copiedItemsOf(items, [position]), editor.version) : undefined,
							cut: services.clipboard ? () => {
								services.clipboard?.copy(_copiedItemsOf(items, [position]), editor.version);
								write(without([position]));
							} : undefined,
							moveUp: position > 0 ? () => write(_movedItems(items, [position], position - 1)) : undefined,
							moveDown: position < items.length - 1 ? () => write(_movedItems(items, [position], position + 1)) : undefined,
							remove: () => write(without([position]))
						}}
					/>
				)}
			/>
		</span>
	);
}

/**
 * The items of a list as the row is to write them: those edited, else those the document writes.
 * @param value The list as the row edits it.
 * @param view The view of the list.
 * @returns The items.
 */
export function getListItemsOf(value: RowValue, view: TermData): readonly ListItemValue[] {
	if (value.kind === 'written' && value.items) {
		return value.items;
	}

	return (view.collection?.items ?? []).map(item => ({ kind: 'written', view: item }));
}

/**
 * Indicate whether the items of a list can be edited: each item is written where it can be kept by
 * its place, as the items of a list the document writes are.
 * @param view The view of the list.
 * @returns `true` for a list whose items can be edited.
 */
export function canEditListItems(view: TermData): boolean {
	return view.anchor !== undefined && view.collection !== undefined && view.collection.items.every(item => item.anchor !== undefined && !item.collection);
}

/**
 * The items with some moved together to another place.
 * @param items The items.
 * @param from The indexes of the items, in order.
 * @param to The index the first of them has afterwards.
 * @returns The items in their new order.
 */
function _movedItems(items: readonly ListItemValue[], from: readonly number[], to: number): ListItemValue[] {
	const moved = items.filter((_, position) => !from.includes(position));

	moved.splice(to, 0, ...from.map(position => items[position]));

	return moved;
}

/**
 * Some items as the clipboard takes them: an item the document writes as a copy of it, and a new
 * one as its term.
 * @param items The items.
 * @param positions The places of the items, in order.
 * @returns The values.
 */
function _copiedItemsOf(items: readonly ListItemValue[], positions: readonly number[]): StatementValue[] {
	return positions.flatMap((position): StatementValue[] => {
		const item = items[position];

		if (item?.kind === 'written') {
			return item.view.anchor !== undefined ? [{ kind: 'copy', anchor: item.view.anchor }] : [];
		}

		return item ? [{ kind: 'term', term: item.term }] : [];
	});
}

/**
 * The items with another one at a place among them.
 * @param items The items.
 * @param at The place.
 * @param item The item.
 * @returns The items.
 */
function _withItemAt(items: readonly ListItemValue[], at: number, item: ListItemValue): ListItemValue[] {
	return [...items.slice(0, at), item, ...items.slice(at)];
}
