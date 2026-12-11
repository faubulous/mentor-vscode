import { KeyboardEvent, MouseEvent, useRef, useState } from 'react';
import { NamedNode } from '@rdfjs/types';
import { getTermLabel } from '@src/services/resource/term-labels';
import { PredicateData, ResourceCardBodyData } from '../form-editor-model';
import { useOverflowing } from '../hooks/use-overflowing';
import { useFormEditorContext } from '../state/form-editor-context';
import { HighlightedText } from './highlighted-text';

/**
 * Properties of the {@link DocumentHeaderDescription} component.
 */
export interface DocumentHeaderDescriptionProps {
	/**
	 * The description of the resource the header is the card of.
	 */
	description: string;

	/**
	 * The statements of the resource, once they are loaded, which tell the row of the description.
	 */
	cardBody?: ResourceCardBodyData;

	/**
	 * Expands the header and puts the focus on the row of a property.
	 * @param predicate The predicate of the property.
	 */
	onOpen: (predicate: NamedNode) => void;
}

/**
 * The description of the collapsed header of the form as text on the page, cut after the lines the
 * header allows. While it is cut, or shown whole, Show more and Show less under it show it whole
 * and cut it again, without opening the header, which a click on the description, or Enter on it,
 * does at the row of the description, once the statements tell which row that is.
 * @param props The description, the statements and what opens the row of a property.
 * @returns The description, with Show more under it while it is cut.
 */
export function DocumentHeaderDescription({ description, cardBody, onOpen }: DocumentHeaderDescriptionProps): React.JSX.Element {
	const { descriptionPredicates = [], filterText } = useFormEditorContext();
	const textRef = useRef<HTMLDivElement>(null);
	const [whole, setWhole] = useState(false);
	const cut = useOverflowing(textRef, description);
	const property = cardBody ? _descriptionPropertyOf(cardBody, descriptionPredicates) : undefined;
	const predicate = property?.predicate.term as NamedNode | undefined;

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (predicate && (event.key === 'Enter' || event.key === ' ')) {
			event.preventDefault();
			onOpen(predicate);
		}
	};

	const toggleWhole = (event: MouseEvent<HTMLButtonElement>): void => {
		event.stopPropagation();
		setWhole(current => !current);
	};

	return (
		<div className="document-header-description">
			<div
				ref={textRef}
				className={`document-header-description-text${whole ? ' is-whole' : ''}${predicate ? ' is-opener' : ''}`}
				role={predicate ? 'button' : undefined}
				tabIndex={predicate ? -1 : undefined}
				aria-label={property ? `${getTermLabel(property.predicate)}: open the property` : undefined}
				onClick={predicate ? () => onOpen(predicate) : undefined}
				onKeyDown={predicate ? handleKeyDown : undefined}
			>
				<HighlightedText text={description} query={filterText} />
			</div>
			{(cut || whole) && (
				<div className="document-header-description-more">
					<button type="button" className="add-link" aria-expanded={whole} onClick={toggleWhole} onKeyDown={event => event.stopPropagation()}>
						{whole ? 'Show less' : 'Show more'}
					</button>
				</div>
			)}
		</div>
	);
}

/**
 * The property the description of a resource is read from: that of the most preferred description
 * predicate the resource has.
 * @param cardBody The statements of the resource.
 * @param descriptionPredicates The description predicates, most preferred first.
 * @returns The property, or `undefined` where the resource has none of them.
 */
function _descriptionPropertyOf(cardBody: ResourceCardBodyData, descriptionPredicates: readonly NamedNode[]): PredicateData | undefined {
	return descriptionPredicates
		.map(candidate => cardBody.predicates.find(property => property.predicate.term.equals(candidate)))
		.find(property => property !== undefined);
}
