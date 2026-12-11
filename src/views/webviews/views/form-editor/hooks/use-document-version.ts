import { useEffect } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { owl } from '@faubulous/mentor-rdf';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { useFormEditorContext } from '../state/form-editor-context';
import { LanguageFilter } from '../state/language-filter';
import { useDataServiceUpdates } from './use-resource-card-body';

/**
 * The version of the document as the resource describing it states it by `owl:versionInfo`, in the
 * language the form is read in, kept current as the statements of the resource load.
 * @param dataService Supplies the statements of the resource.
 * @param resource The resource describing the document, where there is one.
 * @returns The version, or `undefined` where the resource states none.
 */
export function useDocumentVersion(dataService: IResourceDataService, resource: NamedNode | BlankNode | undefined): string | undefined {
	useDataServiceUpdates(dataService);

	const { languageFilter = LanguageFilter.ALL } = useFormEditorContext();
	const cardBody = resource ? dataService.getCardBody(resource) ?? dataService.getStaleCardBody?.(resource) : undefined;
	const current = resource !== undefined && dataService.getCardBody(resource) !== undefined;

	// The header holds the statements of the resource current, whichever view is shown.
	useEffect(() => {
		if (resource && !current) {
			dataService.request([resource]);
		}
	}, [resource, current, dataService]);

	const version = cardBody?.predicates.find(property => property.predicate.term.equals(owl.versionInfo))?.values.find(value => languageFilter.shows(value.term));

	return version?.term.value;
}
