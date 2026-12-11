import { MouseEvent, useRef } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { MenuControl } from '../hooks/use-menu';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { ContextMenuActions, ContextMenuTarget } from '../state/context-menu-target';
import { useFormEditorContext } from '../state/form-editor-context';
import { CardUsage } from './card-usage';
import { HighlightedText } from './highlighted-text';
import { ResourceCardMenu } from './resource-card-menu';
import { ResourceCardSummary } from './resource-card-summary';
import { ResourceCardTitle } from './resource-card-title';
import { ResourceIri } from './resource-iri';
import { TypeIcon } from './type-icon';
import { DragHandle } from '../state/drag-handle';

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
	 * What the ⋮ menu does with the place of the card and its nested cards, besides what the title
	 * bar gives it.
	 */
	actions: Pick<ContextMenuActions, 'insertAbove' | 'insertBelow' | 'moveUp' | 'moveDown' | 'expandAll' | 'collapseAll'>;

	/**
	 * The ⋮ menu, which a right-click on the card opens as well.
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
}

/**
 * The title bar of a card of the list, which stays in view while the card scrolls: the chevron, the
 * type of the resource as the icon of its kind, the usage count and the ⋮ menu of the card. The
 * icon stays where it is whether the card is collapsed or expanded. Collapsed, the card names the
 * resource after the icon by its label, in the single-line view of the form followed by
 * its description on the same line; the chevron of a collapsed card is a Tab stop. Expanded, the bar
 * shows the IRI of the resource, by its prefixed name where the document declares a prefix for its
 * namespace, followed by the label the document gives it while the bar is stuck to the top of the
 * view, so the bar names the card it heads once the row of the label has scrolled away; the row of
 * the types leads the statements of the card. A blank node without a label is named by its
 * statements, muted, in place of the label, collapsed and expanded. A
 * click on the bar, but on its other buttons, its fields and its menu, toggles the card and puts the
 * focus on the chevron, which marks the card. A card that can be moved is dragged by its bar.
 * @param props The resource, the state of the card and what its buttons do.
 * @returns The title bar.
 */
export function ResourceCardTitleBar({ cardHeader, expanded, onToggle, actions, menu, labelled = false, description, drafted = false, drag }: ResourceCardTitleBarProps): React.JSX.Element {
	const { readOnly, onRevealInTextEditor, onRemoveResource, filterText, clipboard } = useFormEditorContext();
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
	const chevronLabel = expanded ? 'Collapse' : 'Expand';
	// A card of the list is named by its label; an open card by its IRI, which its label follows while
	// the bar is stuck. A blank node without a label is named by its statements instead.
	const summary = !cardHeader.label && cardHeader.summary?.length ? cardHeader.summary : undefined;
	const named = labelled && summary === undefined;

	const chevronRef = useRef<HTMLButtonElement>(null);

	// A click on the bar puts the focus on the chevron, and on what is no button or field of the bar
	// toggles the card.
	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		const control = event.target instanceof Element ? event.target.closest('button, .form-menu, .input-field') : null;

		if (control && control !== chevronRef.current) {
			return;
		}

		chevronRef.current?.focus();

		if (!control) {
			onToggle();
		}
	};

	return (
		<div className={`resource-card-title-bar${expanded ? '' : ' is-collapsed'}${drag ? ' is-draggable' : ''}`} {...getStatusLineAttributes(drafted ? undefined : cardHeader.subject)} onClick={handleClick} draggable={drag !== undefined} onDragStart={drag?.onDragStart} onDragEnd={drag?.onDragEnd}>
			<button ref={chevronRef} type="button" className="icon-button resource-card-chevron" tabIndex={expanded ? -1 : 0} aria-expanded={expanded} aria-label={chevronLabel} title={chevronLabel} onClick={onToggle}>
				<vscode-icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16}></vscode-icon>
			</button>
			{/* A draft has no type yet, nor a kind to tell: its place stays free, so its text stands on the text edge. */}
			{drafted ? <span className="type-icon" aria-hidden="true" /> : <TypeIcon cardHeader={cardHeader} />}
			{named && !expanded && <ResourceCardTitle cardHeader={cardHeader} />}
			{labelled && summary && <ResourceCardSummary summary={summary} />}
			{expanded && <ResourceIri cardHeader={cardHeader} />}
			{named && expanded && cardHeader.hasLabel && <ResourceCardTitle cardHeader={cardHeader} />}
			{labelled && !expanded && description && <span className="resource-card-description"><HighlightedText text={description} query={filterText} /></span>}
			<span className="resource-card-title-end">
				{cardHeader.usageCount !== undefined && <CardUsage count={cardHeader.usageCount} />}
			</span>
			<span className="resource-card-tools">
				<ResourceCardMenu target={target} control={menu} />
			</span>
		</div>
	);
}
