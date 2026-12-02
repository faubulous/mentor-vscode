import { useEffect } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useResourceCardBody } from '../hooks/use-resource-card-body';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { CardUsage } from './card-usage';
import { PinnedPropertiesList } from './pinned-properties-list';
import { ResourceCardTitle } from './resource-card-title';
import { ResourceCardTypes } from './resource-card-types';

/**
 * Properties of the {@link CompactResourceCard} component.
 */
export interface CompactResourceCardProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * Supplies the statements of the resource, which its pinned properties are read from.
	 */
	dataService: IResourceDataService;
}

/**
 * The card of a resource in its most compact density, as a tooltip shows it, laid out as a collapsed
 * card of the list: a title bar with the types of the resource as pills, or the chip of its kind,
 * and its usage count; the label under it in the size of a title; the pinned properties; and a
 * footer with the IRI. What the reasoner infers it shows as the form does: in italics, where shown.
 * It has no controls, no placeholders and no empty rows, and takes no part in editing.
 * @param props The resource and where its statements come from.
 * @returns The card.
 */
export function CompactResourceCard({ cardHeader, dataService }: CompactResourceCardProps): React.JSX.Element {
	const { cardBody, stale } = useResourceCardBody(dataService, cardHeader.subject);
	const pins = cardHeader.pins ?? [];
	const identifier = cardHeader.subject.termType === 'NamedNode' ? cardHeader.subject.value : `_:${cardHeader.subject.value}`;

	// The pinned properties are read from the statements, which are asked for while they are not current.
	useEffect(() => {
		if (pins.length > 0 && (!cardBody || stale)) {
			dataService.request([cardHeader.subject]);
		}
	}, [pins.length, cardBody, stale, dataService, cardHeader.subject]);

	return (
		<article className="resource-card is-compact" data-density="tooltip">
			<div className="compact-card-title-bar">
				<ResourceCardTypes cardHeader={cardHeader} />
				{cardHeader.usageCount !== undefined && <CardUsage count={cardHeader.usageCount} />}
			</div>
			<div className="resource-card-heading">
				<ResourceCardTitle cardHeader={cardHeader} />
			</div>
			{pins.length > 0 && cardBody && <PinnedPropertiesList cardBody={cardBody} pins={pins} />}
			<div className="compact-card-footer">
				<span className="compact-card-iri">{identifier}</span>
			</div>
		</article>
	);
}
