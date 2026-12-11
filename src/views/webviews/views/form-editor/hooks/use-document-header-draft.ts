import { NamedNode } from '@rdfjs/types';
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { NamespaceData, ResourceListItemData } from '../form-editor-model';
import { IEditingController } from '../state/editing-controller.interface';
import { getNewDocumentResourceIri } from '../state/new-resource-iri';
import { ResourceDraft } from '../state/resource-draft';

/**
 * The draft of the resource describing a document that no resource describes yet, which the
 * Add property row of the metadata of the document settings opens.
 */
export interface DocumentHeaderDraft {
	/**
	 * The resource of the draft, while the metadata shows a resource the document does not describe:
	 * under an IRI named after the namespace of the document, described at its start once its type
	 * is written. The IRI is kept while the draft is open, and follows the document while it is not.
	 */
	subject?: NamedNode;

	/**
	 * Whether the draft is open: the metadata shows the type row of its resource.
	 */
	expanded: boolean;

	/**
	 * Whether the resource of the draft describes the document now, and its card, which the metadata
	 * shows, is being opened.
	 */
	opening: boolean;

	/**
	 * Opens the draft, or gives it up.
	 */
	toggle: () => void;

	/**
	 * Gives the draft up.
	 */
	close: () => void;
}

/**
 * What the draft of the resource describing the document starts from.
 */
export interface DocumentHeaderDraftOptions {
	/**
	 * The resource describing the document, if there is one.
	 */
	documentResource?: NamedNode;

	/**
	 * The resources of the document, in document order.
	 */
	resources: readonly ResourceListItemData[];

	/**
	 * The namespace declarations of the document.
	 */
	namespaces: readonly NamespaceData[];

	/**
	 * Writes the document, where the form can.
	 */
	editing?: IEditingController;

	/**
	 * Opens the card of the resource describing the document, where it is shown as a card that
	 * opens.
	 * @param resource The resource.
	 */
	onOpen?: (resource: NamedNode) => void;
}

/**
 * The state of the draft of the resource describing the document: open while no resource describes it.
 * The editing controller describes the resource at the start of the document once its type is
 * written. As the document shows it, the draft ends: where the resource describes the document, its
 * card is opened, which the metadata already shows, so that it is described further where it was
 * started.
 * @param options The document and what the draft writes with.
 * @returns The draft.
 */
export function useDocumentHeaderDraft({ documentResource, resources, namespaces, editing, onOpen }: DocumentHeaderDraftOptions): DocumentHeaderDraft {
	const [draft, setDraft] = useState<ResourceDraft>();
	const candidate = useMemo(() => getNewDocumentResourceIri(namespaces, resources), [namespaces, resources]);
	const subject = draft?.subject;
	const described = subject !== undefined && resources.some(resource => resource.subject.equals(subject));
	const opening = described && documentResource?.equals(subject) === true;

	// The editing controller describes the resource where it goes once its type row is written.
	useEffect(() => draft && editing ? editing.addResourceDraft(draft) : undefined, [draft, editing]);

	// The draft ends as the document shows its resource, before the metadata is drawn anew.
	useLayoutEffect(() => {
		if (described && subject) {
			setDraft(undefined);

			if (opening) {
				onOpen?.(subject);
			}
		}
	}, [described, opening, subject, onOpen]);

	const toggle = useCallback(() => setDraft(current => current
		? undefined
		: { subject: candidate, position: { before: resources[0]?.subject } }), [candidate, resources]);

	const close = useCallback(() => setDraft(undefined), []);

	if (opening) {
		return { subject, expanded: true, opening, toggle, close };
	}

	return documentResource === undefined
		? { subject: subject ?? candidate, expanded: subject !== undefined, opening, toggle, close }
		: { expanded: false, opening, toggle, close };
}
