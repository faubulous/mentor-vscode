import * as React from 'react';
import { FocusEvent, KeyboardEvent, ReactNode, useCallback, useEffect, useState } from 'react';
import { useListReorder, useStylesheet } from '../hooks';
import { ObjectListChange } from './object-list-change';
import { ObjectListField } from './object-list-field';
import stylesheet from './object-list-editor.css';

/**
 * A column of an {@link ObjectListEditor}: each item has a text field for it.
 */
export interface ObjectListEditorField {
	/**
	 * The key of the value in an item.
	 */
	key: string;

	/**
	 * The heading of the column.
	 */
	label: string;

	/**
	 * The text shown in the field of the new item while it is empty; the label where absent.
	 */
	placeholder?: string;

	/**
	 * The text shown in the field of an item of the list while it is empty, where it differs from
	 * that of the new item.
	 */
	itemPlaceholder?: string;

	/**
	 * The classes of the heading and the fields of the column.
	 */
	className?: string;
}

/**
 * Properties of the {@link ObjectListEditor} component.
 */
export interface ObjectListEditorProps {
	/**
	 * The items, a value by field key each.
	 */
	items: readonly Record<string, string>[];

	/**
	 * The columns.
	 */
	fields: readonly ObjectListEditorField[];

	/**
	 * Takes the items as changed, and the change.
	 */
	onChange: (items: Record<string, string>[], change: ObjectListChange) => void;

	/**
	 * When typed values are handed over: at every keystroke, the default, or once a field loses the
	 * focus or Enter is pressed. With `change`, the new item is added once the focus leaves its row
	 * or Enter is pressed, and keeps its values until the items change.
	 */
	commitOn?: 'input' | 'change';

	/**
	 * Whether the new item can be added as it is; by default once any of its values is not empty.
	 */
	canAdd?: (item: Record<string, string>) => boolean;

	/**
	 * Whether the items can only be read: no handles, no remove buttons and no new item.
	 */
	readOnly?: boolean;

	/**
	 * Shown under an item, such as why a change was not made; the new item has the place after the
	 * last item.
	 */
	renderItemFooter?: (index: number) => ReactNode;

	/**
	 * The classes of the list.
	 */
	className?: string;
}

/**
 * Edits a list of items with several text values each, such as prefixes and their namespaces: a
 * row of fields per item under the headings of the columns, dragged by its handle to another
 * place and removed by the button at the end of its last field, and an empty row adding an item.
 * @param props The items, their columns and how changes are handed over.
 * @returns The list.
 */
export function ObjectListEditor({ items, fields, onChange, commitOn = 'input', canAdd = _hasValue, readOnly, renderItemFooter, className }: ObjectListEditorProps): React.JSX.Element {
	useStylesheet('mentor-object-list-editor', stylesheet);

	const [draft, setDraft] = useState<Record<string, string>>({});

	// The new item keeps its values until it is added, also when the owner did not take it.
	useEffect(() => setDraft({}), [items]);

	const handleEdit = useCallback((index: number, key: string, value: string) => {
		onChange(items.map((item, i) => i === index ? { ...item, [key]: value } : { ...item }), { kind: 'edit', index, key, value });
	}, [items, onChange]);

	const handleRemove = useCallback((index: number) => {
		onChange(items.filter((_, i) => i !== index).map(item => ({ ...item })), { kind: 'remove', index });
	}, [items, onChange]);

	const handleMove = useCallback((from: number, to: number) => {
		const next = items.map(item => ({ ...item }));
		const [moved] = next.splice(from, 1);

		next.splice(to, 0, moved);
		onChange(next, { kind: 'move', from, to });
	}, [items, onChange]);

	const handleAdd = useCallback((values: Record<string, string>) => {
		const item = Object.fromEntries(fields.map(field => [field.key, values[field.key] ?? '']));

		if (canAdd(item)) {
			onChange([...items.map(entry => ({ ...entry })), item], { kind: 'add', item });
		}
	}, [items, fields, canAdd, onChange]);

	const reorder = useListReorder(handleMove);

	const handleDraftInput = (key: string, value: string): void => {
		const next = { ...draft, [key]: value };

		if (commitOn === 'input') {
			handleAdd(next);
		} else {
			setDraft(next);
		}
	};

	const handleDraftKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.key === 'Enter') {
			event.preventDefault();
			handleAdd(draft);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			setDraft({});
		}
	};

	const handleDraftBlur = (event: FocusEvent<HTMLDivElement>): void => {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
			handleAdd(draft);
		}
	};

	const renderItem = (item: Record<string, string>, index: number): React.JSX.Element => {
		const itemProps = reorder.itemProps(index);

		return (
			<div {...(readOnly ? {} : itemProps)} className={`object-list-item${readOnly ? '' : ` ${itemProps.className}`}`}>
				{!readOnly && (
					<div className="drag-handle" {...reorder.handleProps(index)}>
						<vscode-icon name="gripper" title="Drag to reorder"></vscode-icon>
					</div>
				)}
				{fields.map((field, column) => (
					<ObjectListField
						key={field.key}
						className={field.className}
						value={item[field.key] ?? ''}
						placeholder={field.itemPlaceholder ?? field.placeholder ?? field.label}
						commitOn={commitOn}
						readOnly={readOnly}
						onCommit={value => handleEdit(index, field.key, value)}
					>
						{!readOnly && column === fields.length - 1 && (
							<vscode-icon slot="content-after" className="object-list-remove" name="close" title="Remove" action-icon onClick={() => handleRemove(index)}></vscode-icon>
						)}
					</ObjectListField>
				))}
			</div>
		);
	};

	const renderNewItem = (): React.JSX.Element => (
		<div
			className="object-list-item is-new"
			onKeyDown={commitOn === 'change' ? handleDraftKeyDown : undefined}
			onBlur={commitOn === 'change' ? handleDraftBlur : undefined}
		>
			<span className="drag-handle-spacer" />
			{fields.map(field => (
				<ObjectListField
					key={field.key}
					className={field.className}
					value={draft[field.key] ?? ''}
					placeholder={field.placeholder ?? field.label}
					commitOn="input"
					onCommit={value => handleDraftInput(field.key, value)}
				/>
			))}
		</div>
	);

	// Rows are keyed by their place, so the fields of the new row become those of the item it adds
	// and keep the focus.
	const rows = readOnly ? items.length : items.length + 1;

	return (
		<div className={['object-list-editor', readOnly ? 'is-read-only' : '', className ?? ''].filter(Boolean).join(' ')} {...(readOnly ? {} : reorder.listProps)}>
			<div className="object-list-header">
				{!readOnly && <span className="drag-handle-spacer" />}
				{fields.map(field => (
					<span key={field.key} className={`object-list-col-header${field.className ? ` ${field.className}` : ''}`}>
						{field.label}
					</span>
				))}
			</div>
			{Array.from({ length: rows }, (_, index) => (
				<div key={index} className="object-list-entry">
					{index < items.length ? renderItem(items[index], index) : renderNewItem()}
					{renderItemFooter?.(index)}
				</div>
			))}
		</div>
	);
}

/**
 * Indicate whether any value of an item is not empty.
 * @param item The item.
 * @returns `true` when one is.
 */
function _hasValue(item: Record<string, string>): boolean {
	return Object.values(item).some(value => value.length > 0);
}
