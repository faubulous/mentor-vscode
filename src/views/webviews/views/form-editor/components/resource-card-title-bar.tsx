import { MouseEvent } from 'react';
import { ResourceCardBodyData, ResourceCardHeaderData } from '../form-editor-model';
import { MenuControl } from '../hooks/use-menu';
import { useFormEditorContext } from '../state/form-editor-context';
import { getCollapsedCardSummary } from '../state/collapsed-card-summary';
import { CardUsage } from './card-usage';
import { HighlightedText } from './highlighted-text';
import { ResourceCardMenu, ResourceCardMenuState } from './resource-card-menu';
import { getShownTypeLabels } from './resource-card-types';

/**
 * Properties of the {@link ResourceCardTitleBar} component.
 */
export interface ResourceCardTitleBarProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * The statements of the resource, once they are known, which the summary of a collapsed card
	 * names.
	 */
	cardBody?: ResourceCardBodyData;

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
 * The header of a card, which stays in view while the card scrolls. Collapsed, it is all of the card
 * but its pinned fields or its description, and a click on it expands the card: the chevron, a Tab
 * stop then, the icon of the kind of the resource alone in a chip, whose tooltip names the types,
 * the label, and a muted line that names the types and the properties of resources, cut off where
 * it runs out of room. Expanded, it holds the chevron, the label, the button that collapses or
 * expands every nested card at once, the usage count and the ⋮ menu of the card.
 * @param props The resource, the state of the card and what its buttons do.
 * @returns The header.
 */
export function ResourceCardTitleBar({ cardHeader, cardBody, expanded, nestedCollapsed, onToggle, onToggleNested, actions, menu }: ResourceCardTitleBarProps): React.JSX.Element {
	const { readOnly, pinScopes = [], showInferred = true, labelPredicates = [], filterText, onRevealInTextEditor, onUnpinAll, onRemoveResource } = useFormEditorContext();
	const position = cardHeader.position;
	const term = cardHeader.subject;
	const unpinnable = cardHeader.pins?.some(pin => pinScopes.includes(pin.scope)) === true;
	const { asserted, inferred } = getShownTypeLabels(cardHeader, showInferred);
	const types = [...asserted, ...inferred];
	const summary = expanded ? '' : getCollapsedCardSummary(types, cardBody, labelPredicates.map(predicate => predicate.value));

	// A click on what is no button of a collapsed header expands the card.
	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		if (!expanded && event.target instanceof Element && !event.target.closest('button, .form-menu')) {
			onToggle();
		}
	};

	return (
		<div className={`resource-card-title-bar${expanded ? '' : ' is-collapsed'}`} onClick={handleClick}>
			<button type="button" className="icon-button resource-card-chevron" tabIndex={expanded ? -1 : 0} aria-expanded={expanded} aria-label={expanded ? 'Collapse' : 'Expand'} title={expanded ? 'Collapse' : 'Expand'} onClick={onToggle}>
				<vscode-icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16}></vscode-icon>
			</button>
			{!expanded && (
				<span className="value-pill resource-card-kind-chip" title={types.join(', ') || undefined} aria-label={types.join(', ') || undefined} role={types.length > 0 ? 'img' : undefined}>
					<span className={`value-ring${cardHeader.iconName ? '' : ' is-new'}`} data-icon={cardHeader.iconName} aria-hidden="true"></span>
				</span>
			)}
			<span className={`resource-card-label${cardHeader.hasLabel ? '' : ' is-unnamed'}`}><HighlightedText text={cardHeader.label} query={filterText} /></span>
			<span className="resource-card-summary" title={summary || undefined}>{summary}</span>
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
