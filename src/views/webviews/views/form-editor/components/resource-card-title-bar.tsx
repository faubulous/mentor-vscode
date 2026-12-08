import { MouseEvent, ReactNode, useRef } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { MenuControl } from '../hooks/use-menu';
import { useFormEditorContext } from '../state/form-editor-context';
import { CardUsage } from './card-usage';
import { MenuItemData } from './menu';
import { ResourceCardMenu, ResourceCardMenuState } from './resource-card-menu';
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
	 * Whether the types stay in the title bar while the card is expanded, as they do in the header of
	 * the form, whose rows lead with them as well.
	 */
	keepsTypes?: boolean;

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
 * and the ⋮ menu of the card. The label of the resource stands in the content of the card.
 * Collapsed, the header names the types of the resource as pills, those the reasoner infers in
 * italics, a resource of no type the icon of its kind alone in a chip, and a click on it expands
 * the card, whose chevron is a Tab stop then. Expanded, the row of the types leads the statements
 * of the card, and a button collapses or expands every nested card at once. A click on the header,
 * but on its other buttons and its menu, puts the focus on the chevron, which marks the card. The
 * header of the form keeps its types while expanded and shows its own tools before the menu, which
 * offers nothing about a place in the list.
 * @param props The resource, the state of the card and what its buttons do.
 * @returns The header.
 */
export function ResourceCardTitleBar({ cardHeader, expanded, nestedCollapsed, onToggle, onToggleNested, actions, menu, name, tools, keepsTypes = false, inBlockList = true, trailingMenuGroups, collapsible = true, drafted = false }: ResourceCardTitleBarProps): React.JSX.Element {
	const { readOnly, pinScopes = [], onRevealInTextEditor, onUnpinAll, onRemoveResource } = useFormEditorContext();
	const described = !drafted;
	const position = cardHeader.position;
	const term = cardHeader.subject;
	const unpinnable = cardHeader.pins?.some(pin => pinScopes.includes(pin.scope)) === true;
	const chevronLabel = `${expanded ? 'Collapse' : 'Expand'}${name ? ` ${name}` : ''}`;

	const chevronRef = useRef<HTMLButtonElement>(null);

	// A click on the header puts the focus on the chevron, and on what is no button of a collapsed header expands the card.
	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		const control = event.target instanceof Element ? event.target.closest('button, .form-menu') : null;

		if (control && control !== chevronRef.current) {
			return;
		}

		chevronRef.current?.focus();

		if (!expanded && !control && collapsible) {
			onToggle();
		}
	};

	return (
		<div className={`resource-card-title-bar${expanded ? '' : ' is-collapsed'}`} onClick={handleClick}>
			{collapsible && (
				<button ref={chevronRef} type="button" className="icon-button resource-card-chevron" tabIndex={expanded ? -1 : 0} aria-expanded={expanded} aria-label={chevronLabel} title={chevronLabel} onClick={onToggle}>
					<vscode-icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16}></vscode-icon>
				</button>
			)}
			{/* A collapsed draft has no types yet, nor a kind to tell. */}
			{(expanded && !keepsTypes) || (drafted && !expanded) ? <span className="resource-card-types" /> : <ResourceCardTypes cardHeader={cardHeader} />}
			{tools}
			{expanded && !tools && (
				<button type="button" className="icon-button" tabIndex={-1} aria-label={nestedCollapsed ? 'Expand all nested' : 'Collapse all nested'} title={nestedCollapsed ? 'Expand all nested' : 'Collapse all nested'} onClick={onToggleNested}>
					<vscode-icon name={nestedCollapsed ? 'expand-all' : 'collapse-all'} size={15}></vscode-icon>
				</button>
			)}
			{!tools && cardHeader.usageCount !== undefined && <CardUsage count={cardHeader.usageCount} />}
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
