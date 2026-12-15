import { NamedNode } from '@rdfjs/types';
import { NamespaceData, ResourceListItemData } from '../form-editor-model';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getCommonNamespace } from '@src/utilities/uri';

/**
 * The local name a new resource is given until it is named.
 */
const NEW_RESOURCE_NAME = 'NewResource';

/**
 * The local name of a new resource describing the document where the namespace itself is taken.
 */
const DOCUMENT_RESOURCE_NAME = 'Ontology';

/**
 * The namespace of new resources where the document neither declares an empty prefix nor names
 * any resource.
 */
const FALLBACK_NAMESPACE = 'http://example.org/';

/**
 * The IRI a new resource stands under until it is named: `NewResource` in the namespace of new
 * resources, and a number after it where the document describes a resource of that IRI already.
 * @param namespaces The namespaces the document declares.
 * @param resources The resources of the document.
 * @returns The IRI.
 */
export function getNewResourceIri(namespaces: readonly NamespaceData[], resources: readonly ResourceListItemData[]): NamedNode {
	return _freeIriOf(`${_newNamespaceOf(namespaces, resources)}${NEW_RESOURCE_NAME}`, resources);
}

/**
 * The IRI a new resource describing the document, such as its ontology, is given: the namespace of
 * new resources without the `#` or `/` it ends with, as an ontology is named after the namespace
 * of its terms, or `Ontology` in that namespace where the document describes a resource of that IRI
 * already, with a number after it where it describes that one too.
 * @param namespaces The namespaces the document declares.
 * @param resources The resources of the document.
 * @returns The IRI.
 */
export function getNewDocumentResourceIri(namespaces: readonly NamespaceData[], resources: readonly ResourceListItemData[]): NamedNode {
	const namespace = _newNamespaceOf(namespaces, resources);
	const named = namespace.replace(/[#/]$/, '');

	if (!resources.some(resource => resource.subject.value === named)) {
		return RdfDataFactory.namedNode(named);
	}

	return _freeIriOf(`${namespace}${DOCUMENT_RESOURCE_NAME}`, resources);
}

/**
 * The namespace new resources are named in: that of the empty prefix the document declares, else
 * the one most of its resources are named in.
 * @param namespaces The namespaces the document declares.
 * @param resources The resources of the document.
 * @returns The namespace.
 */
function _newNamespaceOf(namespaces: readonly NamespaceData[], resources: readonly ResourceListItemData[]): string {
	const named = resources.flatMap(resource => resource.subject.termType === 'NamedNode' ? [resource.subject.value] : []);

	return namespaces.find(candidate => candidate.prefix === '')?.iri ?? getCommonNamespace(named) ?? FALLBACK_NAMESPACE;
}

/**
 * An IRI no resource of the document is described under: the IRI given, or that IRI with the
 * first number from 2 after it that is free.
 * @param iri The IRI.
 * @param resources The resources of the document.
 * @returns The IRI.
 */
function _freeIriOf(iri: string, resources: readonly ResourceListItemData[]): NamedNode {
	const taken = new Set(resources.map(resource => resource.subject.value));
	let number = 1;
	let free = iri;

	while (taken.has(free)) {
		free = `${iri}${++number}`;
	}

	return RdfDataFactory.namedNode(free);
}
