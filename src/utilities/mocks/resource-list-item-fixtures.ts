import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ResourceListItemData, ResourcePillData } from '@src/views/webviews/views/form-editor/form-editor-model';
import { EXAMPLE_NAMESPACE } from './statement-fixtures';

/**
 * Make the list item of a resource of the example namespace.
 * @param localName The local name of the resource.
 * @param extra Further fields of the list item.
 * @returns The list item.
 */
export function createResourceListItem(localName: string, extra: Partial<ResourceListItemData> = {}): ResourceListItemData {
	const iri = `${EXAMPLE_NAMESPACE}${localName}`;

	return {
		subject: RdfDataFactory.namedNode(iri),
		label: localName,
		prefixedName: `ex:${localName}`,
		iconName: 'mentor-rdf-class',
		propertyCount: 2,
		hasLabel: true,
		...extra
	};
}

/**
 * Make the pills of types of the example namespace, as a card header names them.
 * @param labels The labels of the types, which are their local names too.
 * @returns The pills.
 */
export function createTypePills(...labels: string[]): ResourcePillData[] {
	return labels.map(label => ({
		subject: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}${label.replace(/\s+/g, '')}`),
		label,
		prefixedName: `ex:${label.replace(/\s+/g, '')}`,
		iconName: 'mentor-rdf-class',
		hasLabel: true
	}));
}
