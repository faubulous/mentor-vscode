import { describe, expect, it } from 'vitest';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ResourceListItemData } from '../form-editor-model';
import { getNewDocumentResourceIri, getNewResourceIri } from './new-resource-iri';

/**
 * A resource of the document under an IRI.
 * @param iri The IRI.
 * @returns The resource.
 */
const resourceAt = (iri: string): ResourceListItemData => createResourceListItem('x', { subject: RdfDataFactory.namedNode(iri) });

describe('getNewResourceIri', () => {
	it('names a new resource in the namespace of the empty prefix, with a number where the name is taken', () => {
		const namespaces = [{ prefix: '', iri: 'http://example.org/ns#' }];

		expect(getNewResourceIri(namespaces, []).value).toBe('http://example.org/ns#NewResource');
		expect(getNewResourceIri(namespaces, [resourceAt('http://example.org/ns#NewResource')]).value).toBe('http://example.org/ns#NewResource2');
	});
});

describe('getNewDocumentResourceIri', () => {
	it('names the resource describing the document after the namespace of the empty prefix', () => {
		expect(getNewDocumentResourceIri([{ prefix: '', iri: 'http://example.org/ns#' }], []).value).toBe('http://example.org/ns');
		expect(getNewDocumentResourceIri([{ prefix: '', iri: 'https://w3id.org/gist/' }], []).value).toBe('https://w3id.org/gist');
	});

	it('names it after the namespace most resources are named in where no empty prefix is declared', () => {
		const resources = [resourceAt('http://example.org/a/One'), resourceAt('http://example.org/b#Two'), resourceAt('http://example.org/b#Three')];

		expect(getNewDocumentResourceIri([], resources).value).toBe('http://example.org/b');
	});

	it('names it Ontology in the namespace where the namespace itself is taken, with a number where that is taken too', () => {
		const namespaces = [{ prefix: '', iri: 'http://example.org/ns#' }];

		expect(getNewDocumentResourceIri(namespaces, [resourceAt('http://example.org/ns')]).value).toBe('http://example.org/ns#Ontology');
		expect(getNewDocumentResourceIri(namespaces, [resourceAt('http://example.org/ns'), resourceAt('http://example.org/ns#Ontology')]).value).toBe('http://example.org/ns#Ontology2');
	});
});
