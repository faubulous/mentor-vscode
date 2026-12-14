import { MouseEvent, useRef } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { MenuControl } from '../hooks/use-menu';
import { useDragStartOutside } from '../hooks/use-drag-start-outside';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { ContextMenuActions, ContextMenuTarget } from '../state/context-menu-target';
import { useFormEditorContext } from '../state/form-editor-context';
import { CardExpander } from './card-expander';
import { CardUsage } from './card-usage';
import { HighlightedText } from './highlighted-text';
import { ResourceCardMenu } from './resource-card-menu';
import { ResourceCardSummary } from './resource-card-summary';
import { ResourceCardTitle } from './resource-card-title';
import { TypeIcon } from './type-icon';
import { DragHandle } from '../state/drag-handle';
import { TYPE_ROW_SLOT_CLASS } from '../state/type-row-slot-context';

/**
 * Properties of the {@link ResourceCardTitleBar} component.
 */
export interface ResourceCardTitleBarProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * Whether the card is expanded.
	 */
	expanded: boolean;

	/**
	 * Expands the card or folds it again.
	 */
	onToggle: () => void;

	/**
	 * What the menu of the card does with the place of the card and its nested cards, besides what
	 * the title bar gives it.
	 */
	actions: Pick<ContextMenuActions, 'insertAbove' | 'insertBelow' | 'moveUp' | 'moveDown' | 'expandAll' | 'collapseAll'>;

	/**
	 * The menu of the card, which a right-click on the card and Shift+F10 on its expander open, under
	 * the expander for the keys.
	 */
	menu: MenuControl;

	/**
	 * Whether the title bar names the resource after its type icon by its label, or a blank node by
	 * its statements, as the cards of the list do.
	 */
	labelled?: boolean;

	/**
	 * The description of the resource, which the title bar of a collapsed card shows muted after
	 * its label, as the cards of the list do in the one-line view of the form.
	 */
	description?: string;

	/**
	 * Whether the card shows a resource the document does not describe yet, which its menu offers
	 * nothing about: no copy of its IRI, no removal and no reveal. Collapsed, it shows no types.
	 */
	drafted?: boolean;

	/**
	 * What makes the bar the handle the card is dragged by, which then takes no text selection;
	 * absent where the card cannot be moved.
	 */
	drag?: DragHandle;

	/**
	 * Takes the place the row of the types is drawn in while the card is expanded, and `null` once
	 * the place is gone.
	 */
	typeRowSlotRef?: (element: HTMLDivElement | null) => void;
}

/**
 * The title bar of a card of the list, which stays in view while the card scrolls: the type of the
 * resource as the icon of its kind, the name of the resource, the usage count and the expander at
 * its end, which the menu of the card opens under. The icon stays where it is whether the card is
 * collapsed or expanded. Collapsed, the card names the resource after the icon by its label, in the
 * single-line view of the form followed by its description on the same line; the expander of a
 * collapsed card is a Tab stop. A blank node without a label is named by its statements, muted, in
 * place of the label. Expanded, the bar holds the row of the types of the resource after the icon,
 * which the list of the statements draws into it, so the types stay in view while the card
 * scrolls; its predicate takes no input, so a press on it is one on the bar. A click on the bar,
 * but on its fields and its menu, toggles the card and puts the focus on the expander, which marks
 * the card. A card that can be moved is dragged by its bar, but not from the values of the row of
 * the types, whose text the pointer selects.
 * @param props The resource, the state of the card and what its buttons do.
 * @returns The title bar.
 */
export function ResourceCardTitleBar({ cardHeader, expanded, onToggle, actions, menu, labelled = false, description, drafted = false, drag, typeRowSlotRef }: ResourceCardTitleBarProps): React.JSX.Element {
	const { readOnly, onRevealInTextEditor, onShowUsages, onRemoveResource, filterText, clipboard } = useFormEditorContext();
	const described = !drafted;
	const position = cardHeader.position;
	const term = cardHeader.subject;
	const writable = described && !readOnly;
	const target: ContextMenuTarget = {
		kind: 'card',
		expanded,
		actions: {
			revealInEditor: described && position && onRevealInTextEditor ? () => onRevealInTextEditor(position) : undefined,
			toggle: onToggle,
			expandAll: actions.expandAll,
			collapseAll: actions.collapseAll,
			...(described ? { insertAbove: actions.insertAbove, insertBelow: actions.insertBelow, moveUp: actions.moveUp, moveDown: actions.moveDown } : {}),
			cut: writable && clipboard ? () => clipboard.copyResource(term, true) : undefined,
			copy: described && clipboard ? () => clipboard.copyResource(term, false) : undefined,
			copyIri: described && term.termType === 'NamedNode' ? () => void navigator.clipboard.writeText(term.value) : undefined,
			remove: writable && onRemoveResource ? () => onRemoveResource(term) : undefined
		}
	};
	// A collapsed card of the list is named by its label, a blank node without a label by its
	// statements instead; an open card shows the row of its types.
	const summary = !cardHeader.label && cardHeader.summary?.length ? cardHeader.summary : undefined;
	const named = labelled && summary === undefined;
	const barRef = useRef<HTMLDivElement>(null);
	const draggable = useDragStartOutside(barRef, `.${TYPE_ROW_SLOT_CLASS}`) && drag !== undefined;

	// The expander is the button the menu opens under.
	const expanderRef = menu.buttonRef;

	// A click on the bar puts the focus on the expander, and on what is no button or field of the bar
	// toggles the card.
	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		const control = event.target instanceof Element ? event.target.closest('button, .form-menu, .input-field') : null;

		if (control && control !== expanderRef.current) {
			return;
		}

		expanderRef.current?.focus();

		if (!control) {
			onToggle();
		}
	};

	return (
		<div ref={barRef} className={`resource-card-title-bar${expanded ? '' : ' is-collapsed'}${drag ? ' is-draggable' : ''}`} {...getStatusLineAttributes(drafted ? undefined : cardHeader.subject)} onClick={handleClick} draggable={draggable} onDragStart={drag?.onDragStart} onDragEnd={drag?.onDragEnd}>
			{/* A draft has no type yet, nor a kind to tell: its place stays free, so its text stands on the text edge. */}
			{drafted ? <span className="type-icon" aria-hidden="true" /> : <TypeIcon cardHeader={cardHeader} />}
			{named && !expanded && <ResourceCardTitle cardHeader={cardHeader} />}
			{labelled && !expanded && summary && <ResourceCardSummary summary={summary} />}
			{expanded && <div ref={typeRowSlotRef} className={TYPE_ROW_SLOT_CLASS} />}
			{labelled && !expanded && description && <span className="resource-card-description"><HighlightedText text={description} query={filterText} /></span>}
			<span className="resource-card-title-end">
				{cardHeader.usageCount !== undefined && <CardUsage count={cardHeader.usageCount} onShowUsages={described && position && onShowUsages ? () => onShowUsages(position) : undefined} />}
			</span>
			<CardExpander expanded={expanded} onToggle={onToggle} className="resource-card-chevron" tabbable={!expanded} buttonRef={expanderRef} />
			<ResourceCardMenu target={target} control={menu} />
		</div>
	);
}
