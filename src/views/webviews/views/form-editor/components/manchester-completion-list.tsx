import { MouseEvent } from 'react';
import { ManchesterCompletionItem } from '../state/manchester-completion-items';
import { showInTopLayer } from './combobox';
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
 * they are written, names by their labels with their glyphs and IRIs.
 * @param props The items and what picking them does.
 * @returns The list.
 */
export function ManchesterCompletionList({ id, items, active, onActivate, onPick }: ManchesterCompletionListProps): React.JSX.Element {
	return (
		<ul id={id} ref={showInTopLayer} popover="manual" className="combobox-list manchester-completion-list" role="listbox" aria-label="Completions">
			{items.map((item, index) => (
				<li
					key={`${item.keyword ? 'keyword' : 'name'}-${item.insert}`}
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
				</li>
			))}
		</ul>
	);
}
