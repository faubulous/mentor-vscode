// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { NamedNode } from '@rdfjs/types';
import { act, renderHook } from '@testing-library/react';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { useDocumentHeaderDraft } from './use-document-header-draft';

const ONTOLOGY = RdfDataFactory.namedNode('http://example.org/ns');

/**
 * Render the draft of a document no resource describes yet.
 * @returns The draft, how the document is described from then on, and what opens its card.
 */
function renderDraft() {
	const onOpen = vi.fn();
	const rendered = renderHook(({ documentResource }: { documentResource?: NamedNode }) => useDocumentHeaderDraft(documentResource, onOpen), { initialProps: {} });

	return { ...rendered, onOpen };
}

describe('useDocumentHeaderDraft', () => {
	it('opens the card of the resource written once it describes the document', () => {
		const { result, rerender, onOpen } = renderDraft();

		act(() => result.current.toggle());

		expect(result.current.expanded).toBe(true);

		act(() => result.current.close(ONTOLOGY));

		expect(result.current.expanded).toBe(false);
		expect(onOpen).not.toHaveBeenCalled();

		rerender({ documentResource: RdfDataFactory.namedNode(ONTOLOGY.value) });

		expect(onOpen).toHaveBeenCalledWith(ONTOLOGY);
	});

	it('opens no card for a draft given up, and shows no draft once a resource describes the document', () => {
		const { result, rerender, onOpen } = renderDraft();

		act(() => result.current.toggle());
		act(() => result.current.close());
		rerender({ documentResource: ONTOLOGY });

		expect(onOpen).not.toHaveBeenCalled();

		act(() => result.current.toggle());

		expect(result.current.expanded).toBe(false);
	});
});
