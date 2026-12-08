import { Ref } from 'react';
import { NamedNode } from '@rdfjs/types';
import { owl } from '@faubulous/mentor-rdf';
import { getLabelPredicateOf } from '@src/services/resource/term-labels';
import { ResourceCardBodyData, ResourceCardHeaderData } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';
import { LanguageFilter } from '../state/language-filter';
import { HighlightedText } from './highlighted-text';
import { getResourceTooltipAttributes } from './resource-tooltip';

/**
 * Properties of the {@link DocumentHeaderTitle} component.
 */
export interface DocumentHeaderTitleProps {
	/**
	 * The resource the header is the card of.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * The statements of the resource, once they are loaded.
	 */
	cardBody?: ResourceCardBodyData;

	/**
	 * Expands the header and puts the focus on the row of a property, as a click on the title or the
	 * version does.
	 * @param predicate The predicate of the property.
	 */
	onOpen: (predicate: NamedNode) => void;

	/**
	 * The element of the title, which the context bar appears for once it has scrolled away.
	 */
	titleRef?: Ref<HTMLDivElement>;
}

/**
 * The title of the header of the form: the primary label of the resource in the size of a page
 * title, with its version after it on the same baseline, as quiet text, where the resource states
 * an `owl:versionInfo`. A click on the title expands the header at the row of its label, where it
 * is edited as the label of any card is, and a click on the version at the row of the version.
 * @param props The resource, its statements and what opens the row of a property.
 * @returns The title.
 */
export function DocumentHeaderTitle({ cardHeader, cardBody, onOpen, titleRef }: DocumentHeaderTitleProps): React.JSX.Element {
	const { labelPredicates = [], languageFilter = LanguageFilter.ALL, filterText } = useFormEditorContext();
	const labelPredicate = cardBody ? getLabelPredicateOf(cardBody.predicates, labelPredicates) : undefined;
	const version = cardBody?.predicates.find(property => property.predicate.term.equals(owl.versionInfo))?.values.find(value => languageFilter.shows(value.term));

	return (
		<div className="document-header-title" ref={titleRef}>
			<h1
				className={`document-header-title-field${cardHeader.hasLabel ? '' : ' is-unnamed'}${labelPredicate ? ' is-opener' : ''}`}
				title={labelPredicate ? 'Open the label' : undefined}
				onClick={labelPredicate ? () => onOpen(labelPredicate) : undefined}
			>
				<HighlightedText text={cardHeader.label} query={filterText} />
			</h1>
			{version && (
				<button type="button" className="document-header-version" tabIndex={-1} aria-label={`Version ${version.term.value}: open the property`} {...getResourceTooltipAttributes(owl.versionInfo)} onClick={() => onOpen(owl.versionInfo)}>
					{version.term.value}
				</button>
			)}
		</div>
	);
}
