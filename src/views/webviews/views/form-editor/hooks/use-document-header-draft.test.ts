// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { NamedNode } from '@rdfjs/types';
import { act, renderHook } from '@testing-library/react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { EXAMPLE_NAMESPACE } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ResourceListItemData } from '../form-editor-model';
import { EditingController } from '../state/editing-controller';
import { useDocumentHeaderDraft } from './use-document-header-draft';

/**
 * The IRI the draft of a document in the example namespace is described under.
 */
const ONTOLOGY = RdfDataFactory.namedNode(EXAMPLE_NAMESPACE.replace(/\/$/, ''));

/**
 * A resource of the document, which the draft is described before.
 */
const THING = createResourceListItem('Thing');

/**
 * The document as the draft sees it: which resource describes it, and which resources it holds.
 */
interface DocumentState {
	/**
	 * The resource describing the document, if any.
	 */
	documentResource?: NamedNode;

	/**
	 * The resources of the document.
	 */
	resources: ResourceListItemData[];
}

/**
 * Render the draft of a document no resource describes yet.
 * @returns The draft, the controller it writes with, how the document changes, and what opens its card.
 */
function renderDraft() {
	const onOpen = vi.fn();
	const editing = new EditingController(createEditingHostStub());
	const namespaces = [{ prefix: 'ex', iri: EXAMPLE_NAMESPACE }];
	const rendered = renderHook((state: DocumentState) => useDocumentHeaderDraft({ ...state, namespaces, editing, onOpen }), { initialProps: { resources: [THING] } as DocumentState });

	return { ...rendered, editing, onOpen };
}

describe('useDocumentHeaderDraft', () => {
	it('opens a draft under an IRI named after the namespace, which the editing controller describes before the first resource', () => {
		const { result, editing } = renderDraft();

		expect(result.current).toMatchObject({ subject: ONTOLOGY, expanded: false });
		expect(editing.isResourceDraft(ONTOLOGY)).toBe(false);

		act(() => result.current.toggle());

		expect(result.current).toMatchObject({ subject: ONTOLOGY, expanded: true });
		expect(editing.isResourceDraft(ONTOLOGY)).toBe(true);

		act(() => result.current.toggle());

		expect(result.current).toMatchObject({ subject: ONTOLOGY, expanded: false });
		expect(editing.isResourceDraft(ONTOLOGY)).toBe(false);
	});

	it('ends the draft as the document shows its resource, and opens its card where it describes the document', () => {
		const { result, rerender, onOpen } = renderDraft();
		const described = { ...createResourceListItem('ns'), subject: ONTOLOGY };

		act(() => result.current.toggle());
		rerender({ documentResource: ONTOLOGY, resources: [described, THING] });

		expect(onOpen).toHaveBeenCalledWith(ONTOLOGY);
		expect(result.current.subject).toBeUndefined();
	});

	it('opens no card for a resource that does not describe the document, nor for a draft given up', () => {
		const { result, rerender, onOpen } = renderDraft();

		act(() => result.current.toggle());
		act(() => result.current.close());
		act(() => result.current.toggle());
		rerender({ resources: [{ ...createResourceListItem('ns'), subject: ONTOLOGY }, THING] });

		expect(onOpen).not.toHaveBeenCalled();
		expect(result.current.expanded).toBe(false);
		expect(result.current.subject).not.toEqual(ONTOLOGY);
	});
});
