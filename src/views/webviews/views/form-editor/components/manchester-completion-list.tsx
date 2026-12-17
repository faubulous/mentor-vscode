import { KeyboardEvent, MouseEvent } from 'react';
import { ManchesterCompletionItem } from '../state/manchester-completion-items';
import { OptionMarks, showInTopLayer } from './combobox';
import { ResourceIcon } from './resource-icon';

/**
 * Properties of the {@link ManchesterCompletionList} component.
 */
export interface ManchesterCompletionListProps {
	/**
	 * The identifier of the list, which the text area refers to.
	 */
	id: string;

	/**
	 * The items, in order.
	 */
	items: readonly ManchesterCompletionItem[];

	/**
	 * The index of the item the arrows stand on.
	 */
	active: number;

	/**
	 * Called with the index of the item the pointer rests on.
	 * @param index The index.
	 */
	onActivate: (index: number) => void;

	/**
	 * Called with the item picked.
	 * @param item The item.
	 */
	onPick: (item: ManchesterCompletionItem) => void;
}

/**
 * The keywords and names that may be written at the caret of a text of class expressions, as a
 * list of options under the text, which looks as the list of a picker does. Keywords are shown as
 * they are written, names by their labels with their glyphs, IRIs and marks.
 * @param props The items and what picking them does.
 * @returns The list.
 */
export function ManchesterCompletionList({ id, items, active, onActivate, onPick }: ManchesterCompletionListProps): React.JSX.Element {
	return (
		<ul id={id} ref={showInTopLayer} popover="manual" className="combobox-list manchester-completion-list" role="listbox" aria-label="Completions">
			{items.map((item, index) => (
				<li
					key={item.iri ?? `keyword-${item.insert}`}
					id={`${id}-${index}`}
					className={`combobox-option${item.keyword ? ' is-keyword' : ''}${index === active ? ' is-active' : ''}`}
					role="option"
					aria-selected={index === active}
					// The text keeps the focus, so the press must not take it.
					onMouseDown={(event: MouseEvent) => event.preventDefault()}
					onMouseEnter={() => onActivate(index)}
					onClick={() => onPick(item)}
				>
					{item.iconName && <ResourceIcon iconName={item.iconName} size={14} />}
					<span className="combobox-option-label">{item.label}</span>
					{item.detail && <span className="combobox-option-detail">{item.detail}</span>}
					<OptionMarks marks={item.marks} />
				</li>
			))}
		</ul>
	);
}

/**
 * Handle a key the open list of completions takes: the arrows move among the items, Enter and Tab
 * pick the item the arrows stand on, Tab letting the focus move on, and Escape closes the list.
 * @param event The key event.
 * @param items The items.
 * @param active The index of the item the arrows stand on.
 * @param setActive Moves the arrows to an item.
 * @param pick Picks an item.
 * @param close Closes the list.
 * @returns Whether the list took the key.
 */
export function handleCompletionListKey(event: KeyboardEvent<HTMLElement>, items: readonly ManchesterCompletionItem[], active: number, setActive: (index: number) => void, pick: (item: ManchesterCompletionItem) => void, close: () => void): boolean {
	if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
		return false;
	}

	switch (event.key) {
		case 'ArrowDown':
			setActive((active + 1) % items.length);
			break;
		case 'ArrowUp':
			setActive((active - 1 + items.length) % items.length);
			break;
		case 'Enter':
			pick(items[active] ?? items[0]);
			break;
		case 'Tab':
			// Tab takes the highlighted item, as in the suggestions of VS Code, and moves the focus on.
			pick(items[active] ?? items[0]);
			event.stopPropagation();

			return true;
		case 'Escape':
			close();
			break;
		default:
			return false;
	}

	event.preventDefault();
	event.stopPropagation();

	return true;
}
