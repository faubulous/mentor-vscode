import { KeyboardEvent } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { ResourceCardTitle } from './resource-card-title';

/**
 * Properties of the {@link ResourceCardHeader} component.
 */
export interface ResourceCardHeaderProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * Whether the card is expanded, as it is while its statements load.
	 */
	expanded: boolean;

	/**
	 * Expands the card or folds it again.
	 */
	onToggle: () => void;
}

/**
 * The label row of a collapsed card, which is its clickable area: the icon of the kind of the
 * resource under the chevron of the title bar, and the label as the title of the card, starting
 * where the types in the title bar start; it names no predicate.
 * @param props The resource and how the card toggles.
 * @returns The label row.
 */
export function ResourceCardHeader({ cardHeader, expanded, onToggle }: ResourceCardHeaderProps): React.JSX.Element {

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			onToggle();
		}
	};

	return (
		<div className="resource-card-header" role="button" tabIndex={-1} aria-expanded={expanded} onClick={onToggle} onKeyDown={handleKeyDown}>
			<ResourceCardTitle cardHeader={cardHeader} />
		</div>
	);
}
