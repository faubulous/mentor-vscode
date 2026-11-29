import { RDF } from '@faubulous/mentor-rdf/ontologies';
import { getTermLabel } from '@src/services/resource/term-labels';
import { ResourceCardBodyData } from '../form-editor-model';

/**
 * What separates the parts of the summary of a collapsed card.
 */
const SEPARATOR = ' · ';

/**
 * The muted line that sums a collapsed card up after its label: the names of its types, then each
 * property whose values are resources, as the name of the property and the names of its values,
 * such as `Class · subClassOf Plant`. Properties of literals, blank nodes and lists, the type and the
 * label predicates are left out, as are the values the reasoner infers.
 * @param typeLabels The names of the types of the resource.
 * @param cardBody The statements of the resource, once they are known.
 * @param labelPredicates The IRIs of the predicates the label of the resource is read from.
 * @returns The summary, empty for a resource of no type and no such property.
 */
export function getCollapsedCardSummary(typeLabels: readonly string[], cardBody: ResourceCardBodyData | undefined, labelPredicates: readonly string[]): string {
	const types = typeLabels.length > 0 ? [typeLabels.join(', ')] : [];
	const properties = (cardBody?.predicates ?? []).flatMap(property => {
		const predicate = property.predicate.term;

		if (predicate.termType !== 'NamedNode' || predicate.value === RDF.type || labelPredicates.includes(predicate.value)) {
			return [];
		}

		const resources = property.values.filter(value => value.term.termType === 'NamedNode' && !value.inferred && !value.collection);

		return resources.length > 0 ? [`${getTermLabel(property.predicate)} ${resources.map(getTermLabel).join(', ')}`] : [];
	});

	return [...types, ...properties].join(SEPARATOR);
}
