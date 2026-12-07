import { NamedNode } from '@rdfjs/types';
import { PinnedProperty, PredicateData, ResourceCardBodyData, TermData } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';
import { LanguageFilter } from '../state/language-filter';
import { getLabelPredicateOf } from '@src/services/resource/term-labels';
import { PinnedPropertyEntry } from './pinned-property-entry';

/**
 * Properties of the {@link PinnedPropertiesList} component.
 */
export interface PinnedPropertiesListProps {
	/**
	 * The statements of the resource.
	 */
	cardBody: ResourceCardBodyData;

	/**
	 * The properties pinned for the types of the resource, in order.
	 */
	pins: readonly PinnedProperty[];

	/**
	 * Expand the card and go to the row of a property; absent where the items open nothing, as in
	 * the compact card of a tooltip.
	 * @param predicate The predicate of the property.
	 */
	onOpen?: (predicate: NamedNode) => void;

	/**
	 * The properties left out, as the header of the form leaves out those it shows by its title.
	 */
	excluded?: readonly NamedNode[];

	/**
	 * How the items are laid out: as fields under captions in a card, or as text on the page in the
	 * header of the form, where a description is cut after two lines.
	 */
	layout?: PinnedPropertiesLayout;
}

/**
 * How the pinned properties of a collapsed card are laid out: as fields in a card, or as text on
 * the page in the header of the form.
 */
export type PinnedPropertiesLayout = 'card' | 'page';

/**
 * A pinned property a collapsed card shows, with its values the form shows.
 */
interface PinnedPropertyItem {
	/**
	 * The pin.
	 */
	pin: PinnedProperty;

	/**
	 * The property.
	 */
	property: PredicateData;

	/**
	 * The values shown, those of other languages left out.
	 */
	values: TermData[];
}

/**
 * The pinned properties of a collapsed card, in the order the document writes them, as items that
 * flow from left to right: the predicate as a caption, marked when it is pinned for oneself only,
 * above its values. Resources are small pills, numbers monospace, blank nodes and lists a line that
 * names them. A description runs the full width, cut after a few lines with Show more after it,
 * which shows it whole. A property the resource does not have is left out, and so is the label the
 * card shows as its title. Where the card can open, a click on an item, or Enter on it, expands the
 * card at that property.
 * @param props The statements, the pins and what opens a property.
 * @returns The items, or nothing when the resource has no pinned property.
 */
export function PinnedPropertiesList({ cardBody, pins, onOpen, excluded = [], layout = 'card' }: PinnedPropertiesListProps): React.JSX.Element | null {
	const { descriptionPredicates = [], labelPredicates = [], languageFilter = LanguageFilter.ALL, filterText } = useFormEditorContext();
	const title = getLabelPredicateOf(cardBody.predicates, labelPredicates);
	const shown = pins.filter(pin => !title?.equals(pin.predicate) && !excluded.some(predicate => predicate.equals(pin.predicate)));
	const items = _itemsOf(cardBody, shown, languageFilter);

	if (items.length === 0) {
		return null;
	}

	return (
		<div className={`pinned-properties-list is-${layout}`}>
			{items.map(({ pin, property, values }) => (
				<PinnedPropertyEntry
					key={property.predicate.term.value}
					pin={pin}
					property={property}
					values={values}
					description={descriptionPredicates.some(candidate => candidate.equals(property.predicate.term))}
					filterText={filterText}
					onOpen={onOpen}
				/>
			))}
		</div>
	);
}

/**
 * The pinned properties a resource has, with the values the form shows, in the order the document
 * writes them.
 * @param cardBody The statements of the resource.
 * @param pins The pins.
 * @param languageFilter Which literals are shown.
 * @returns The items, in document order.
 */
function _itemsOf(cardBody: ResourceCardBodyData, pins: readonly PinnedProperty[], languageFilter: LanguageFilter): PinnedPropertyItem[] {
	return cardBody.predicates.flatMap(property => {
		const pin = pins.find(candidate => property.predicate.term.equals(candidate.predicate));
		const values = property.values.filter(value => languageFilter.shows(value.term));

		return pin && values.length > 0 ? [{ pin, property, values }] : [];
	});
}
