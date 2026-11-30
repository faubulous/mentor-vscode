import { useState } from 'react';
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
 * pills, a blank node item as its nested card on a line of its own, and the input of the next item
 * after them, which offers the resources of the workspace and takes a typed prefixed name or IRI.
 * An item goes by the button of its pill, Backspace or Delete, or the menu of its nested card, and
 * moves by Alt and an arrow or by dragging its pill. Every change writes the list anew in its
 * place at once, its written items kept as the document writes them.
 * @param props The list and its row.
 * @returns The box.
 */
export function ListValueField({ value, view, index, edited, ...context }: ListValueFieldProps): React.JSX.Element {
	const [pendingText, setPendingText] = useState('');
	const { editor, services } = edited;
	const items = getListItemsOf(value, view);
	const views = items.map(item => item.kind === 'written' ? item.view : services.resolver.viewOf(item.term));

	const write = (next: readonly ListItemValue[]): void => editor.setListItems(index, next);
	const without = (position: number): ListItemValue[] => items.filter((_, other) => other !== position);

	const create = (): void => {
		const reading = services.reader.readResourceText(pendingText);

		if (reading.term) {
			write([...items, { kind: 'term', term: reading.term }]);
			setPendingText('');
		}
	};

	return (
		<span className="list-value-field">
			<ResourceValues
				resources={views.map((item, position) => ({ view: item, index: position }))}
				targetType="resource"
				pendingText={pendingText}
				placeholder="Add item"
				listItems
				onPendingInput={text => setPendingText(text)}
				onPick={option => {
					editor.pickListItem(index, items, option);
					setPendingText('');
				}}
				onCreate={create}
				onRemove={position => write(without(position))}
				onMove={(from, to) => write(_movedItems(items, from, to))}
				renderBlock={(item, position) => item.nested && (
					<NestedResourceCard
						nested={item.nested}
						dataService={context.dataService}
						depth={context.depth + 1}
						visited={context.visited}
						actions={{
							onMoveUp: position > 0 ? () => write(_movedItems(items, position, position - 1)) : undefined,
							onMoveDown: position < items.length - 1 ? () => write(_movedItems(items, position, position + 1)) : undefined,
							onRemove: () => write(without(position))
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
 * The items with one moved to another place.
 * @param items The items.
 * @param from The index of the item.
 * @param to The index the item has afterwards.
 * @returns The items in their new order.
 */
function _movedItems(items: readonly ListItemValue[], from: number, to: number): ListItemValue[] {
	const moved = items.filter((_, position) => position !== from);

	moved.splice(to, 0, items[from]);

	return moved;
}
