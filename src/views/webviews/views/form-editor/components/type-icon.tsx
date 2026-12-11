import { ResourceCardHeaderData } from '../form-editor-model';
import { getResourceTooltipAttributes } from './resource-tooltip';
import { ResourceIcon } from './resource-icon';

/**
 * Properties of the {@link TypeIcon} component.
 */
export interface TypeIconProps {
	/**
	 * The resource whose type the icon shows.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * The size of the icon, larger in the header of the form.
	 */
	iconSize?: number;
}

/**
 * The type of a resource where its card starts: the icon of the kind of the resource in the blue
 * of the links, without a tile behind it, before its label. The tooltip tells the type.
 * @param props The resource and the size of its icon.
 * @returns The icon.
 */
export function TypeIcon({ cardHeader, iconSize = 16 }: TypeIconProps): React.JSX.Element {
	const label = _typeLabelOf(cardHeader);
	const type = cardHeader.types?.[0]?.subject;

	return (
		<span className="type-icon" role="img" aria-label={label} {...getResourceTooltipAttributes(type)}>
			<ResourceIcon iconName={cardHeader.iconName} size={iconSize} />
		</span>
	);
}

/**
 * The name of the type of a resource: the labels of the types it states, or of the kind of resource
 * its icon shows where it states none.
 * @param cardHeader The resource.
 * @returns The name.
 */
function _typeLabelOf(cardHeader: ResourceCardHeaderData): string {
	const labels = (cardHeader.types ?? []).map(type => type.label);

	return labels.length > 0 ? labels.join(', ') : cardHeader.typeLabel ?? 'Resource';
}
