import { MouseEvent } from 'react';
import { ResourceCardHeaderData, ResourcePillData, TermData } from '../form-editor-model';
import { MenuControl } from '../hooks/use-menu';
import { useFormEditorContext } from '../state/form-editor-context';
import { CardUsage } from './card-usage';
import { ResourceCardMenu, ResourceCardMenuState } from './resource-card-menu';
import { ValuePill } from './value-pill';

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
	 * Receives the element the statements of the card show the types in, where they are edited in
	 * place; absent while the header shows them as the list knows them.
	 */
	typesElement?: (element: HTMLElement | null) => void;
}

/**
 * The header of a card, which stays in view while the card scrolls: the chevron, the types of the
 * resource as pills, those the reasoner infers in italics, the usage count and the ⋮ menu of the
 * card; a resource of no type shows the icon of its kind alone in a chip instead of the pills. The
 * label of the resource stands in the content of the card. Collapsed, a click on the header expands
 * the card, whose chevron is a Tab stop then. Expanded, the statements of the card edit the types
 * in place, and a button collapses or expands every nested card at once.
 * @param props The resource, the state of the card and what its buttons do.
 * @returns The header.
 */
export function ResourceCardTitleBar({ cardHeader, expanded, nestedCollapsed, onToggle, onToggleNested, actions, menu, typesElement }: ResourceCardTitleBarProps): React.JSX.Element {
	const { readOnly, pinScopes = [], showInferred = true, onRevealInTextEditor, onUnpinAll, onRemoveResource } = useFormEditorContext();
	const position = cardHeader.position;
	const term = cardHeader.subject;
	const unpinnable = cardHeader.pins?.some(pin => pinScopes.includes(pin.scope)) === true;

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
			{typesElement ? <span ref={typesElement} className="resource-card-types" /> : _typePillsOf(cardHeader, showInferred)}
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

/**
 * The types of a resource as the list knows them, as pills that only read, those the reasoner
 * infers in italics; for a resource of no type, the icon of its kind alone in a chip.
 * @param cardHeader The resource.
 * @param showInferred Whether the form shows what is inferred.
 * @returns The pills.
 */
function _typePillsOf(cardHeader: ResourceCardHeaderData, showInferred: boolean): React.JSX.Element {
	const asserted = cardHeader.types ?? [];
	const inferred = showInferred ? (cardHeader.inferredTypes ?? []).filter(type => !asserted.some(other => other.subject.equals(type.subject))) : [];

	if (asserted.length === 0 && inferred.length === 0) {
		return (
			<span className="resource-card-types">
				<span className="value-pill resource-card-kind-chip">
					<span className={`value-ring${cardHeader.iconName ? '' : ' is-new'}`} data-icon={cardHeader.iconName} aria-hidden="true"></span>
				</span>
			</span>
		);
	}

	return (
		<span className="resource-card-types" role="group" aria-label="Types">
			{[...asserted, ...inferred.map(type => ({ ...type, inferred: true }))].map(type => <ValuePill key={type.subject.value} view={_viewOf(type)} />)}
		</span>
	);
}

/**
 * The view a pill shows a type with.
 * @param type The type.
 * @returns The view.
 */
function _viewOf(type: ResourcePillData & { inferred?: boolean }): TermData {
	return { term: type.subject, label: type.label, prefixedName: type.prefixedName, iconName: type.iconName, editable: false, inferred: type.inferred };
}
