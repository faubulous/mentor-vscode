import { MouseEvent, useRef } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { MenuControl } from '../hooks/use-menu';
import { useFormEditorContext } from '../state/form-editor-context';
import { CardUsage } from './card-usage';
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

}

/**
 * The header of a card, which stays in view while the card scrolls: the chevron, the usage count
 * and the ⋮ menu of the card. The label of the resource stands in the content of the card.
 * Collapsed, the header names the types of the resource as pills, those the reasoner infers in
 * italics, a resource of no type the icon of its kind alone in a chip, and a click on it expands
 * the card, whose chevron is a Tab stop then. Expanded, the row of the types leads the statements
 * of the card, and a button collapses or expands every nested card at once. A click on the header,
 * but on its other buttons and its menu, puts the focus on the chevron, which marks the card.
 * @param props The resource, the state of the card and what its buttons do.
 * @returns The header.
 */
export function ResourceCardTitleBar({ cardHeader, expanded, nestedCollapsed, onToggle, onToggleNested, actions, menu }: ResourceCardTitleBarProps): React.JSX.Element {
	const { readOnly, pinScopes = [], onRevealInTextEditor, onUnpinAll, onRemoveResource } = useFormEditorContext();
	const position = cardHeader.position;
	const term = cardHeader.subject;
	const unpinnable = cardHeader.pins?.some(pin => pinScopes.includes(pin.scope)) === true;

	const chevronRef = useRef<HTMLButtonElement>(null);

	// A click on the header puts the focus on the chevron, and on what is no button of a collapsed header expands the card.
	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		const control = event.target instanceof Element ? event.target.closest('button, .form-menu') : null;

		if (control && control !== chevronRef.current) {
			return;
		}

		chevronRef.current?.focus();

		if (!expanded && !control) {
			onToggle();
		}
	};

	return (
		<div className={`resource-card-title-bar${expanded ? '' : ' is-collapsed'}`} onClick={handleClick}>
			<button ref={chevronRef} type="button" className="icon-button resource-card-chevron" tabIndex={expanded ? -1 : 0} aria-expanded={expanded} aria-label={expanded ? 'Collapse' : 'Expand'} title={expanded ? 'Collapse' : 'Expand'} onClick={onToggle}>
				<vscode-icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16}></vscode-icon>
			</button>
			{expanded ? <span className="resource-card-types" /> : <ResourceCardTypes cardHeader={cardHeader} />}
			{expanded && (
				<button type="button" className="icon-button" tabIndex={-1} aria-label={nestedCollapsed ? 'Expand all nested' : 'Collapse all nested'} title={nestedCollapsed ? 'Expand all nested' : 'Collapse all nested'} onClick={onToggleNested}>
					<vscode-icon name={nestedCollapsed ? 'expand-all' : 'collapse-all'} size={15}></vscode-icon>
				</button>
			)}
			{cardHeader.usageCount !== undefined && <CardUsage count={cardHeader.usageCount} />}
			<span className="resource-card-tools">
				<ResourceCardMenu
					state={{
						...actions,
						expanded,
						prefixedName: cardHeader.prefixedName,
						onToggle,
						onReveal: position && onRevealInTextEditor ? () => onRevealInTextEditor(position) : undefined,
						onCopyIri: term.termType === 'NamedNode' ? () => void navigator.clipboard.writeText(term.value) : undefined,
						onUnpinAll: unpinnable && onUnpinAll ? () => onUnpinAll(term) : undefined,
						onRemove: !readOnly && onRemoveResource ? () => onRemoveResource(term) : undefined
					}}
					control={menu}
				/>
			</span>
		</div>
	);
}
