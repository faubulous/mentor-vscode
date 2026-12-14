import { FocusEvent, KeyboardEvent, useMemo, useRef } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { ResourceCardBodyData } from '../form-editor-model';
import { ResourceCardDraft } from '../state/resource-card-draft-context';
import { useFormEditorContext } from '../state/form-editor-context';
import { getDraftCardBody } from '../state/resource-draft';
import { ResourceCardBodyState } from './use-resource-card-body';

/**
 * What the card of a draft resource is drawn with.
 */
export interface ResourceCardDraftState extends ResourceCardBodyState {
	/**
	 * The draft, while the document does not describe the resource; none once it does.
	 */
	draft?: ResourceCardDraft;

	/**
	 * Gives the draft up where the focus leaves the card while the resource is not being described,
	 * once what its rows were writing is written; a text a row could not write keeps the card.
	 */
	onBlur?: (event: FocusEvent<HTMLElement>) => void;

	/**
	 * Gives the draft up on Escape, unless an open list of options closed on it.
	 */
	onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}

/**
 * The statements of a card and how it gives up a draft: a draft resource has none until the
 * document describes it, which shows its type row only; then the card shows the statements the
 * document holds, as any card does, and stays the card it was.
 * @param subject The resource.
 * @param loaded The statements the document holds about the resource.
 * @param draft The draft, where the card shows a resource the document does not describe yet.
 * @returns The statements and the handlers of the card.
 */
export function useResourceCardDraftState(subject: NamedNode | BlankNode, loaded: ResourceCardBodyState, draft: ResourceCardDraft | undefined): ResourceCardDraftState {
	const { editing } = useFormEditorContext();
	const drafted = draft !== undefined && loaded.cardBody === undefined;
	const draftBody = useMemo<ResourceCardBodyData>(() => getDraftCardBody(subject), [subject]);
	const writingRef = useRef<Promise<boolean>[]>([]);
	const heldDraft = useMemo<ResourceCardDraft | undefined>(() => draft && {
		...draft,
		holdWhile: writing => {
			writingRef.current.push(writing);
		}
	}, [draft]);

	if (!drafted || !heldDraft) {
		return loaded;
	}

	// Once its types are on their way, the resource is no draft any more, and the card stays.
	const pending = (): boolean => subject.termType === 'NamedNode' && editing?.isResourceDraft(subject) === true;

	return {
		cardBody: draftBody,
		stale: false,
		draft: heldDraft,
		onBlur: event => {
			const card = event.currentTarget;
			const next = event.relatedTarget;
			const writing = writingRef.current;

			writingRef.current = [];

			if (next instanceof Node && card.contains(next)) {
				return;
			}

			// The rows write on leaving, which the blur of the card follows before they are done.
			void Promise.all(writing).then(written => {
				if (written.every(Boolean) && !card.contains(card.ownerDocument.activeElement) && pending()) {
					heldDraft.onGiveUp();
				}
			});
		},
		onKeyDown: event => {
			if (event.key === 'Escape' && pending()) {
				event.preventDefault();
				event.stopPropagation();
				heldDraft.onGiveUp();
			}
		}
	};
}
