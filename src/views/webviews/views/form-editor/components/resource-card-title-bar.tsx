import { MouseEvent, ReactNode, Ref, useRef } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { MenuControl } from '../hooks/use-menu';
import { useFormEditorContext } from '../state/form-editor-context';
import { CardUsage } from './card-usage';
import { HighlightedText } from './highlighted-text';
import { MenuItemData } from './menu';
import { ResourceCardMenu, ResourceCardMenuState } from './resource-card-menu';
import { ResourceCardTitle } from './resource-card-title';
import { ResourceIri } from './resource-iri';
import { ResourceCardTypes } from './resource-card-types';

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
	 * Whether the nested cards of the card were last asked to collapse.
	 */
	nestedCollapsed: boolean;

	/**
	 * Expands the card or folds it again.
	 */
	onToggle: () => void;

	/**
	 * Collapses every nested card of the card, or expands them again.
	 */
	onToggleNested: () => void;

	/**
	 * What the ⋮ menu does with the place of the card and its properties, besides what the title bar
	 * gives it.
	 */
	actions: Pick<ResourceCardMenuState, 'onAddProperty' | 'onInsertResource' | 'onComment' | 'onMoveUp' | 'onMoveDown'>;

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
	 * Whether the card shows a resource the document does not describe yet, which its menu offers
	 * nothing about: no copy of its IRI, no removal, no reveal and no unpinning. Collapsed, it shows
	 * no types.
	 */
	drafted?: boolean;
}

/**
 * The header of a card, which stays in view while the card scrolls: the chevron, the usage count
 * and the ⋮ menu of the card. Collapsed, the header names the types of the resource as pills, those
 * the reasoner infers in italics, a resource of no type the icon of its kind alone in a chip, in a
 * card of the list followed by the label of the resource, in the one-line view of the form by its
 * description as well, and a click on it expands
 * the card, whose chevron is a Tab stop then. Expanded, the header shows the IRI of the resource in
 * their place, by its prefixed name where the document declares a prefix for its namespace, the row of the types leads the
 * statements of the card, and a button collapses or expands every nested card at once. A click on the header,
 * but on its other buttons and its menu, puts the focus on the chevron, which marks the card. The
 * header of the form shows its own tools before the menu, which offers nothing about a place in the
 * list.
 * @param props The resource, the state of the card and what its buttons do.
 * @returns The header.
 */
export function ResourceCardTitleBar({ cardHeader, expanded, nestedCollapsed, onToggle, onToggleNested, actions, menu, name, tools, barRef, labelled = false, description, inBlockList = true, trailingMenuGroups, collapsible = true, drafted = false }: ResourceCardTitleBarProps): React.JSX.Element {
	const { readOnly, pinScopes = [], onRevealInTextEditor, onUnpinAll, onRemoveResource, filterText } = useFormEditorContext();
	const described = !drafted;
	const position = cardHeader.position;
	const term = cardHeader.subject;
	const unpinnable = cardHeader.pins?.some(pin => pinScopes.includes(pin.scope)) === true;
	const chevronLabel = `${expanded ? 'Collapse' : 'Expand'}${name ? ` ${name}` : ''}`;

	const chevronRef = useRef<HTMLButtonElement>(null);

	// A click on the header puts the focus on the chevron, and on what is no button of a collapsed header expands the card.
	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		const control = event.target instanceof Element ? event.target.closest('button, .form-menu, .input-field') : null;

		if (control && control !== chevronRef.current) {
			return;
		}

		chevronRef.current?.focus();

		if (!expanded && !control && collapsible) {
			onToggle();
		}
	};

	return (
		<div ref={barRef} className={`resource-card-title-bar${expanded ? '' : ' is-collapsed'}`} onClick={handleClick}>
			{collapsible && (
				<button ref={chevronRef} type="button" className="icon-button resource-card-chevron" tabIndex={expanded ? -1 : 0} aria-expanded={expanded} aria-label={chevronLabel} title={chevronLabel} onClick={onToggle}>
					<vscode-icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16}></vscode-icon>
				</button>
			)}
			{/* Expanded, the IRI takes the place of the types, which the row of the types shows; a draft has none yet, nor a kind to tell. */}
			{expanded || drafted ? <span className="resource-card-types">{expanded && <ResourceIri cardHeader={cardHeader} />}</span> : <ResourceCardTypes cardHeader={cardHeader} />}
			{labelled && !expanded && <ResourceCardTitle cardHeader={cardHeader} />}
			{labelled && !expanded && description && <span className="resource-card-description"><HighlightedText text={description} query={filterText} /></span>}
			{!tools && cardHeader.usageCount !== undefined && <CardUsage count={cardHeader.usageCount} />}
			{tools}
			{expanded && !tools && (
				<button type="button" className="icon-button" tabIndex={-1} aria-label={nestedCollapsed ? 'Expand all nested' : 'Collapse all nested'} title={nestedCollapsed ? 'Expand all nested' : 'Collapse all nested'} onClick={onToggleNested}>
					<vscode-icon name={nestedCollapsed ? 'expand-all' : 'collapse-all'} size={15}></vscode-icon>
				</button>
			)}
			<span className="resource-card-tools">
				<ResourceCardMenu
					state={{
						...actions,
						expanded,
						inBlockList,
						trailingGroups: trailingMenuGroups,
						prefixedName: cardHeader.prefixedName,
						onToggle: collapsible ? onToggle : undefined,
						// The header of the form is revealed from the action bar of the editor.
						onReveal: described && inBlockList && position && onRevealInTextEditor ? () => onRevealInTextEditor(position) : undefined,
						onCopyIri: described && term.termType === 'NamedNode' ? () => void navigator.clipboard.writeText(term.value) : undefined,
						onUnpinAll: described && unpinnable && onUnpinAll ? () => onUnpinAll(term) : undefined,
						onRemove: described && !readOnly && onRemoveResource ? () => onRemoveResource(term) : undefined
					}}
					control={menu}
				/>
			</span>
		</div>
	);
}
