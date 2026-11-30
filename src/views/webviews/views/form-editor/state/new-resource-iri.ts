import { NamedNode } from '@rdfjs/types';
import { NamespaceData, ResourceListItemData } from '../form-editor-model';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

/**
 * The local name a new resource is given until it is named.
 */
const NEW_RESOURCE_NAME = 'NewResource';

/**
 * The namespace of new resources where the document neither declares an empty prefix nor names
 * any resource.
 */
const FALLBACK_NAMESPACE = 'http://example.org/';

/**
 * The IRI a new resource stands under until it is named: `NewResource` in the namespace of the empty
 * prefix the document declares, else in the namespace most of its resources are named in, and a
 * number after it where the document describes a resource of that IRI already.
 * @param namespaces The namespaces the document declares.
 * @param resources The resources of the document.
 * @returns The IRI.
 */
export function getNewResourceIri(namespaces: readonly NamespaceData[], resources: readonly ResourceListItemData[]): NamedNode {
	const namespace = namespaces.find(candidate => candidate.prefix === '')?.iri ?? _commonNamespaceOf(resources) ?? FALLBACK_NAMESPACE;
	const taken = new Set(resources.map(resource => resource.subject.value));
	let number = 1;
	let iri = `${namespace}${NEW_RESOURCE_NAME}`;

	while (taken.has(iri)) {
		iri = `${namespace}${NEW_RESOURCE_NAME}${++number}`;
	}

	return RdfDataFactory.namedNode(iri);
}

/**
 * The namespace most of the named resources of a document are named in.
 * @param resources The resources.
 * @returns The namespace, or `undefined` where no resource is named.
 */
function _commonNamespaceOf(resources: readonly ResourceListItemData[]): string | undefined {
	const counts = new Map<string, number>();

	for (const resource of resources) {
		if (resource.subject.termType === 'NamedNode') {
			const namespace = _namespaceOf(resource.subject.value);

			counts.set(namespace, (counts.get(namespace) ?? 0) + 1);
		}
	}

	let common: string | undefined;

	for (const [namespace, count] of counts) {
		if (common === undefined || count > counts.get(common)!) {
			common = namespace;
		}
	}

	return common;
}

/**
 * The namespace of an IRI: the IRI up to its last `#` or `/`.
 * @param iri The IRI.
 * @returns The namespace.
 */
function _namespaceOf(iri: string): string {
	return iri.slice(0, Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1);
}
