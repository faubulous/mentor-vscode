import { MouseEvent, ReactNode, Ref, useRef } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { MenuControl } from '../hooks/use-menu';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { ContextMenuActions, ContextMenuTarget } from '../state/context-menu-target';
import { useFormEditorContext } from '../state/form-editor-context';
import { CardUsage } from './card-usage';
import { HighlightedText } from './highlighted-text';
import { MenuItemData } from './menu';
import { ResourceCardMenu } from './resource-card-menu';
import { ResourceCardTitle } from './resource-card-title';
import { ResourceIri } from './resource-iri';
import { TypeTile } from './type-tile';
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
	 * What the card is called beside its chevron, which names the card it expands and collapses,
	 * where the card has no title in its title bar to tell it; absent for a card of the list.
	 */
	name?: string;

	/**
	 * The tools of the title bar before its menu, in place of the toggle of the nested cards and the
	 * usages, as the header of the form has; absent for a card of the list.
	 */
	tools?: ReactNode;

	/**
	 * The element of the title bar, which the context bar appears for once it has scrolled away
	 * from the header of the form.
	 */
	barRef?: Ref<HTMLDivElement>;

	/**
	 * Whether the title bar of the collapsed card names the resource after its types, as the cards
	 * of the list do.
	 */
	labelled?: boolean;

	/**
	 * The description of the resource, which the title bar of a collapsed card shows muted after
	 * its label, as the cards of the list do in the one-line view of the form.
	 */
	description?: string;

	/**
	 * Whether the card stands among the blocks of the list, which its menu moves it and adds to
	 * around it; the header of the form stands apart.
	 */
	inBlockList?: boolean;

	/**
	 * The groups of items the menu ends with, as the header of the form adds those of the form.
	 */
	trailingMenuGroups?: readonly (readonly MenuItemData[])[];

	/**
	 * Whether the chevron expands and collapses the card; where it does not, the title bar has no
	 * chevron.
	 */
	collapsible?: boolean;

	/**
	 * The title the bar shows after the tile while the card is collapsed, as the header of the form
	 * shows the title of the document; a card of the list shows its label where it is labelled.
	 */
	heading?: ReactNode;

	/**
	 * The size of the icon of the tile of the type.
	 */
	tileIconSize?: number;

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
 * The title bar of a card, which stays in view while the card scrolls: the chevron, the type of the
 * resource as the icon of its kind on a tile, the usage count and the ⋮ menu of the card. The tile
 * stays where it is whether the card is collapsed or expanded. Collapsed, a card of the list names
 * the resource after the tile by its label, in the single-line view of the form followed by its
 * description on the same line. A click on the bar of a card of the list expands or collapses the
 * card, which the bar tells by a fill under the pointer; the chevron of a collapsed card is a Tab
 * stop. Expanded, the bar shows the IRI of the resource in place of the label, by its prefixed
 * name where the document declares a prefix for its namespace, and the row of the types leads the
 * statements of the card. A click on the bar, but on its other buttons, its fields and its menu,
 * puts the focus on the chevron, which marks the card. The header of the form shows the title of
 * the document after the tile while it is collapsed, expands and collapses by its chevron only, and
 * shows its own tools before the menu, which offers nothing about a place in the
 * list. A part of the bar that opens a row of the card, as the title of the header does, does not
 * toggle it. A card that can be moved is dragged by its bar.
 * @param props The resource, the state of the card and what its buttons do.
 * @returns The title bar.
 */
export function ResourceCardTitleBar({ cardHeader, expanded, onToggle, actions, menu, name, tools, barRef, labelled = false, description, inBlockList = true, trailingMenuGroups, collapsible = true, heading, tileIconSize, drafted = false, drag }: ResourceCardTitleBarProps): React.JSX.Element {
	const { readOnly, onRevealInTextEditor, onRemoveResource, filterText, clipboard } = useFormEditorContext();
	const described = !drafted;
	const position = cardHeader.position;
	const term = cardHeader.subject;
	const placed = inBlockList && described;
	const writable = placed && !readOnly;
	// The header of the form is neither inserted beside, moved nor removed.
	const target: ContextMenuTarget = {
		kind: inBlockList ? 'card' : 'header',
		expanded,
		actions: {
			revealInEditor: described && position && onRevealInTextEditor ? () => onRevealInTextEditor(position) : undefined,
			toggle: collapsible ? onToggle : undefined,
			expandAll: actions.expandAll,
			collapseAll: actions.collapseAll,
			...(placed ? { insertAbove: actions.insertAbove, insertBelow: actions.insertBelow, moveUp: actions.moveUp, moveDown: actions.moveDown } : {}),
			cut: writable && clipboard ? () => clipboard.copyResource(term, true) : undefined,
			copy: described && clipboard ? () => clipboard.copyResource(term, false) : undefined,
			copyIri: described && term.termType === 'NamedNode' ? () => void navigator.clipboard.writeText(term.value) : undefined,
			remove: writable && onRemoveResource ? () => onRemoveResource(term) : undefined
		}
	};
	const chevronLabel = `${expanded ? 'Collapse' : 'Expand'}${name ? ` ${name}` : ''}`;

	const chevronRef = useRef<HTMLButtonElement>(null);

	// A click on the bar puts the focus on the chevron, and on what is no button or field of the bar
	// toggles a card of the list; the header of the form toggles by its chevron only.
	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		const control = event.target instanceof Element ? event.target.closest('button, .form-menu, .input-field, .is-opener') : null;

		if (control && control !== chevronRef.current) {
			return;
		}

		chevronRef.current?.focus();

		if (!control && collapsible && inBlockList) {
			onToggle();
		}
	};

	return (
		<div ref={barRef} className={`resource-card-title-bar${expanded ? '' : ' is-collapsed'}${drag ? ' is-draggable' : ''}`} {...getStatusLineAttributes(drafted ? undefined : cardHeader.subject)} onClick={handleClick} draggable={drag !== undefined} onDragStart={drag?.onDragStart} onDragEnd={drag?.onDragEnd}>
			{collapsible && (
				<button ref={chevronRef} type="button" className="icon-button resource-card-chevron" tabIndex={expanded ? -1 : 0} aria-expanded={expanded} aria-label={chevronLabel} title={chevronLabel} onClick={onToggle}>
					<vscode-icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16}></vscode-icon>
				</button>
			)}
			{/* A draft has no type yet, nor a kind to tell. */}
			{!drafted && <TypeTile cardHeader={cardHeader} iconSize={tileIconSize} />}
			{expanded && <ResourceIri cardHeader={cardHeader} />}
			{!expanded && heading}
			{labelled && !expanded && <ResourceCardTitle cardHeader={cardHeader} />}
			{labelled && !expanded && description && <span className="resource-card-description"><HighlightedText text={description} query={filterText} /></span>}
			<span className="resource-card-title-end">
				{!tools && cardHeader.usageCount !== undefined && <CardUsage count={cardHeader.usageCount} />}
				{tools}
			</span>
			<span className="resource-card-tools">
				<ResourceCardMenu target={target} trailingGroups={trailingMenuGroups} control={menu} />
			</span>
		</div>
	);
}
