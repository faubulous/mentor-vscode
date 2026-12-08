import { NamedNode } from '@rdfjs/types';
import { useCallback, useEffect, useState } from 'react';

/**
 * The draft of the resource describing a document that no resource describes yet, which the
 * chevron of the header of the form opens.
 */
export interface DocumentHeaderDraft {
	/**
	 * Whether the header shows the draft.
	 */
	expanded: boolean;

	/**
	 * Opens the draft, or closes it again.
	 */
	toggle: () => void;

	/**
	 * Closes the draft once its resource is written, or given up.
	 * @param written The resource, where the document describes it now.
	 */
	close: (written?: NamedNode) => void;
}

/**
 * The state of the draft of the header of the form: open while no resource describes the document,
 * and once the resource of the draft is written and describes the document, its card is opened, so
 * that it is described further where it was started.
 * @param documentResource The resource describing the document, if there is one.
 * @param onOpen Opens the card of the resource describing the document.
 * @returns The draft.
 */
export function useDocumentHeaderDraft(documentResource: NamedNode | undefined, onOpen: (resource: NamedNode) => void): DocumentHeaderDraft {
	const [expanded, setExpanded] = useState(false);
	const [written, setWritten] = useState<NamedNode>();

	// The card opens as the document shows the resource written, which may come after the write is settled.
	useEffect(() => {
		if (written && documentResource?.equals(written)) {
			setWritten(undefined);
			onOpen(written);
		}
	}, [written, documentResource, onOpen]);

	const toggle = useCallback(() => setExpanded(current => !current), []);

	const close = useCallback((resource?: NamedNode) => {
		setExpanded(false);
		setWritten(resource);
	}, []);

	return { expanded: expanded && documentResource === undefined, toggle, close };
}
