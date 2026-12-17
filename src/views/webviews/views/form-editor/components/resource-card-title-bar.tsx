import { MouseEvent, useRef } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useDragStartOutside } from '../hooks/use-drag-start-outside';
import { MenuControl } from '../hooks/use-menu';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { ContextMenuActions, ContextMenuTarget } from '../state/context-menu-target';
import { useFormEditorContext } from '../state/form-editor-context';
import { CardExpander } from './card-expander';
import { CardUsage } from './card-usage';
import { HighlightedText } from './highlighted-text';
import { ResourceCardMenu } from './resource-card-menu';
import { ResourceCardSummary } from './resource-card-summary';
import { ResourceCardTitle } from './resource-card-title';
import { ResourceIri } from './resource-iri';
import { TypeIcon } from './type-icon';
import { DragHandle } from '../state/drag-handle';

/**
 * The schemes of the IRIs the menu of a card offers to open, which a browser opens.
 */
const OPENED_SCHEMES = /^https?:\/\//i;

/**
 * The field of the IRI in the title bar, whose text the pointer selects rather than dragging the card.
 */
const IRI_FIELD_SELECTOR = '.resource-card-iri-field';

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
	 * nothing about: no copy of its IRI, no removal and no reveal, and whose IRI nothing renames.
	 * Collapsed, it shows no types.
	 */
	drafted?: boolean;

	/**
	 * What makes the bar the handle the card is dragged by, which then takes no text selection;
	 * absent where the card cannot be moved.
	 */
	drag?: DragHandle;
}

/**
 * The title bar of a card of the list, which stays in view while the card scrolls: the type of the
 * resource as the icon of its kind, the name of the resource, the usage count and the expander at
 * its end, which the menu of the card opens under. The icon stays where it is whether the card is
 * collapsed or expanded, and so does the name of the resource after it: its label while the card is
 * collapsed, and its IRI once it is expanded, whose rows show the label, so the bar names the card
 * by its identifier while its rows scroll by; in the single-line view of the form a collapsed card
 * is followed by its description on the same line. A blank node is named by its label, else by its
 * statements, muted, in either state. The expander of a collapsed card is a Tab stop. A click on
 * the bar, but on its fields and its menu, toggles the card and puts the focus on the expander,
 * which marks the card. A card that can be moved is dragged by its bar, but by the field of its IRI.
 * @param props The resource, the state of the card and what its buttons do.
 * @returns The title bar.
 */
export function ResourceCardTitleBar({ cardHeader, expanded, onToggle, actions, menu, labelled = false, description, drafted = false, drag }: ResourceCardTitleBarProps): React.JSX.Element {
	const { readOnly, onRevealInTextEditor, onOpenExternal, onShowUsages, onRemoveResource, filterText, clipboard } = useFormEditorContext();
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
			openInBrowser: described && term.termType === 'NamedNode' && OPENED_SCHEMES.test(term.value) && onOpenExternal ? () => onOpenExternal(term.value) : undefined,
			remove: writable && onRemoveResource ? () => onRemoveResource(term) : undefined
		}
	};
	// A card of the list is named by its label, a blank node without a label by its statements instead.
	const summary = !cardHeader.label && cardHeader.summary?.length ? cardHeader.summary : undefined;
	const named = labelled && summary === undefined;
	// An expanded card is named by its IRI, a blank node by its label or statements as before.
	const identified = labelled && expanded && term.termType === 'NamedNode';
	const barRef = useRef<HTMLDivElement>(null);
	const draggable = useDragStartOutside(barRef, IRI_FIELD_SELECTOR) && drag !== undefined;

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
			{identified && <ResourceIri cardHeader={cardHeader} renamable={!drafted} />}
			{!identified && named && <ResourceCardTitle cardHeader={cardHeader} />}
			{!identified && labelled && summary && <ResourceCardSummary summary={summary} />}
			{labelled && !expanded && description && <span className="resource-card-description"><HighlightedText text={description} query={filterText} /></span>}
			<span className="resource-card-title-end">
				{cardHeader.usageCount !== undefined && <CardUsage count={cardHeader.usageCount} onShowUsages={described && position && onShowUsages ? () => onShowUsages(position) : undefined} />}
			</span>
			<CardExpander expanded={expanded} onToggle={onToggle} className="resource-card-chevron" tabbable={!expanded} buttonRef={expanderRef} />
			<ResourceCardMenu target={target} control={menu} />
		</div>
	);
}
