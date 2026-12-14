import { BlankNode } from '@rdfjs/types';
import { MouseEvent, RefObject } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { DragHandle } from '../state/drag-handle';
import { CardExpander } from './card-expander';
import { TypeIcon } from './type-icon';

/**
 * Properties of the {@link NestedCardTitleBar} component.
 */
export interface NestedCardTitleBarProps {
	/**
	 * The blank node of the card.
	 */
	term: BlankNode;

	/**
	 * The header of the node, which tells its type; absent while it is not loaded.
	 */
	cardHeader?: ResourceCardHeaderData;

	/**
	 * Whether the card is expanded.
	 */
	expanded: boolean;

	/**
	 * Expands the card or collapses it again, putting the focus on the expander.
	 */
	onToggle: () => void;

	/**
	 * Takes the expander, which the menu of the card opens under.
	 */
	expanderRef: RefObject<HTMLButtonElement | null>;

	/**
	 * What drags the node among the values of its row by the title bar; absent where the node does
	 * not move so.
	 */
	drag?: DragHandle;
}

/**
 * The title bar of a nested card, built as that of a card of the list, collapsed or expanded: the
 * type of the node as the icon of its kind, the id of the node, and the expander at its end. The
 * name of the type is left to the row of the types. A click on the bar toggles this card only,
 * and the card is dragged by it among the values of its row.
 * @param props The node, the state of the card and what the bar does.
 * @returns The title bar.
 */
export function NestedCardTitleBar({ term, cardHeader, expanded, onToggle, expanderRef, drag }: NestedCardTitleBarProps): React.JSX.Element {
	const name = `_:${term.value}`;

	// A click anywhere but on the expander, which toggles the card itself, toggles it; the row the
	// card is a value of takes none of these clicks.
	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		event.stopPropagation();

		if (event.target instanceof Element && event.target.closest('.nested-card-chevron')) {
			return;
		}

		onToggle();
	};

	return (
		<div className={`nested-card-title-bar${drag ? ' is-draggable' : ''}`} onClick={handleClick} draggable={drag !== undefined} onDragStart={drag?.onDragStart} onDragEnd={drag?.onDragEnd}>
			{cardHeader ? <TypeIcon cardHeader={cardHeader} /> : <span className="type-icon" aria-hidden="true" />}
			<span className="nested-card-name" title={name}>{name}</span>
			<CardExpander expanded={expanded} onToggle={onToggle} className="nested-card-chevron" tabbable={!expanded} buttonRef={expanderRef} />
		</div>
	);
}
