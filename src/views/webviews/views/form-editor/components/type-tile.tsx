import { ResourceCardHeaderData } from '../form-editor-model';
import { getResourceTooltipAttributes } from './resource-tooltip';
import { ResourceIcon } from './resource-icon';

/**
 * Properties of the {@link TypeTile} component.
 */
export interface TypeTileProps {
	/**
	 * The resource whose type the tile shows.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * Whether the label of the type follows its icon on the tile, as on the header of the form; on a
	 * card the icon stands for the type alone.
	 */
	labelled?: boolean;
}

/**
 * The type of a resource where its card starts: the icon of the kind of the resource on a small
 * shaded tile before its label, the one fill a card has at rest. The header of the form shows the
 * label of the type after the icon, as a pill of the same shade. The tooltip tells the type.
 * @param props The resource and whether its type is labelled.
 * @returns The tile.
 */
export function TypeTile({ cardHeader, labelled = false }: TypeTileProps): React.JSX.Element {
	const label = _typeLabelOf(cardHeader);
	const type = cardHeader.types?.[0]?.subject;

	return (
		<span className={`type-tile${labelled ? ' is-labelled' : ''}`} role="img" aria-label={label} {...getResourceTooltipAttributes(type)}>
			<ResourceIcon iconName={cardHeader.iconName} size={10} />
			{labelled && <span className="type-tile-label" aria-hidden="true">{label}</span>}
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
