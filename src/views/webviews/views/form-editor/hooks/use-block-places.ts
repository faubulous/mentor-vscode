import { BlankNode, NamedNode } from '@rdfjs/types';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { termToString } from 'rdf-string';
import { getLocalPartAndQuery } from '@src/utilities/uri';
import { EditOperation } from '@src/services/editing/edit-operation';
import { CommentFormBlock, FormBlock, getNextResourceIndex } from '../state/form-block';
import { useFormEditorContext } from '../state/form-editor-context';
import { NewCommentPosition } from '../state/comment-editor';
import { END_OF_DOCUMENT, getInsertionGap } from '../state/insertion-gap';
import { getNewResourceIri } from '../state/new-resource-iri';
import { OperationWriter } from '../state/operation-writer';
import { ResourceCardDraft } from '../state/resource-card-draft-context';
import { getDraftCardHeader, NewResourcePosition } from '../state/resource-draft';
import { ResourceCardPlaceActions } from '../components/resource-card';

/**
 * What is being inserted among the blocks of the form: a comment of its own, written where its
 * position names, or a resource, with the text its type field starts with, at the place above a
 * block, or at the end of the list.
 */
export type BlockInsert =
	| { kind: 'comment'; key: string; position: NewCommentPosition }
	| { kind: 'resource'; key: string; subject: NamedNode; position: NewResourcePosition; typeText?: string };

/**
 * How a comment of its own moves among the blocks of the form; a direction it cannot move in is
 * absent.
 */
export interface CommentMoves {
	/**
	 * Move the comment one place up.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the comment one place down.
	 */
	onMoveDown?: () => void;
}

/**
 * What the blocks of the form do with their places.
 */
export interface BlockPlaces {
	/**
	 * The blocks the list shows: those of the form, and the card of a resource being inserted at
	 * the gap it was asked for at, under the key of the block it becomes once it is described.
	 */
	shown: readonly FormBlock[];

	/**
	 * The draft a block of the list shows, while it is the card of a resource being inserted.
	 * @param blockId The key of the block.
	 * @returns The draft, or none.
	 */
	draftOf: (blockId: string) => ResourceCardDraft | undefined;

	/**
	 * Whether the form adds and moves blocks: where it can write the document and no filter hides
	 * blocks.
	 */
	writable: boolean;

	/**
	 * What is being inserted, if anything.
	 */
	insert?: BlockInsert;

	/**
	 * Close what is being inserted, written or given up.
	 */
	closeInsert: () => void;

	/**
	 * Insert a comment at a gap between the blocks shown.
	 * @param index The index of the block the gap stands before; the number of blocks for the end.
	 */
	insertCommentAt: (index: number) => void;

	/**
	 * Insert a resource at a gap between the blocks shown.
	 * @param index The index of the block the gap stands before; the number of blocks for the end.
	 * @param typeText The text the type field of the new resource starts with, if any.
	 */
	insertResourceAt: (index: number, typeText?: string) => void;

	/**
	 * What the card of a resource does with its place.
	 * @param index The index of the block of the card.
	 * @returns The actions; none where the form cannot add or move there.
	 */
	cardActionsOf: (index: number) => ResourceCardPlaceActions | undefined;

	/**
	 * How a comment of its own moves.
	 * @param index The index of the block of the comment.
	 * @returns The moves; none where the form cannot move it.
	 */
	commentMovesOf: (index: number) => CommentMoves;
}

/**
 * Keep what is inserted among the blocks of the form, and write the moves of the resources and the
 * comments of their own. A resource being inserted is a card among the blocks, a draft, until the
 * document describes it: then the block of the resource takes its place under the same key, so
 * the card stays. A block that moves keeps the focus where it was. Where the form cannot write the
 * document, or a filter hides blocks whose places count, nothing is added or moved. The indexes the
 * places are asked by are those of the blocks shown.
 * @param blocks The blocks of the form, in order.
 * @param version The document version the blocks belong to.
 * @param filtering Whether a filter narrows the list.
 * @returns What the blocks do with their places.
 */
export function useBlockPlaces(blocks: readonly FormBlock[], version: number, filtering: boolean): BlockPlaces {
	const { editing, readOnly, namespaces, resources } = useFormEditorContext();
	const [insert, setInsert] = useState<BlockInsert>();
	const focused = useRef<HTMLElement | null>(null);
	const writable = editing !== undefined && !readOnly && !filtering;

	// The element that had the focus when its block moved takes it back once the list is drawn anew.
	useEffect(() => {
		const element = focused.current;

		if (element?.isConnected && document.activeElement !== element) {
			focused.current = null;
			element.focus({ preventScroll: true });
		}
	}, [blocks]);

	const closeInsert = useCallback(() => setInsert(undefined), []);
	const shownInsert = writable ? insert : undefined;
	const draft = useResourceDraft(shownInsert, blocks, closeInsert);
	const shown = draft.shown;
	const indexOf = draft.indexOf;

	const insertResource = (key: string, position: NewResourcePosition, typeText?: string): void => {
		setInsert({ kind: 'resource', key, subject: getNewResourceIri(namespaces, resources ?? []), position, typeText });
	};

	const insertComment = (shownIndex: number): void => {
		const gap = getInsertionGap(blocks, indexOf(shownIndex));

		setInsert({ kind: 'comment', key: gap.key, position: gap.comment });
	};

	const move = (subject: NamedNode | BlankNode, operation: EditOperation): void => {
		focused.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		editing?.requestWrite(new OperationWriter(subject, version, [operation]));
	};

	const cardActionsOf = (shownIndex: number): ResourceCardPlaceActions | undefined => {
		const index = indexOf(shownIndex);
		const block = shown[shownIndex] === blocks[index] ? blocks[index] : undefined;

		if (!writable || block?.kind !== 'resource') {
			return undefined;
		}

		const subject = block.resource.subject;
		const next = getNextResourceIndex(blocks, index, 1);

		return {
			onInsertResource: placement => placement === 'above'
				? insertResource(blocks[_groupStart(blocks, index)].id, { before: subject })
				: next === undefined ? insertResource(END_OF_DOCUMENT, {}) : insertResource(blocks[_groupStart(blocks, next)].id, { before: _subjectAt(blocks, next) }),
			onComment: () => insertComment(shownIndex),
			onMoveUp: getNextResourceIndex(blocks, index, -1) !== undefined ? () => move(subject, { op: 'moveResource', subject, direction: 'up' }) : undefined,
			onMoveDown: next !== undefined ? () => move(subject, { op: 'moveResource', subject, direction: 'down' }) : undefined
		};
	};

	const commentMovesOf = (shownIndex: number): CommentMoves => {
		const index = indexOf(shownIndex);
		const block = blocks[index];
		const at = block?.kind === 'comment' ? block.anchor : undefined;

		if (!writable || block?.kind !== 'comment' || (at?.kind !== 'resource' && at?.kind !== 'document')) {
			return {};
		}

		return {
			onMoveUp: index > 0 ? () => move(block.subject, { op: 'moveComment', at, direction: 'up' }) : undefined,
			onMoveDown: index < blocks.length - 1 ? () => move(block.subject, { op: 'moveComment', at, direction: 'down' }) : undefined
		};
	};

	return {
		shown,
		draftOf: draft.draftOf,
		writable,
		insert: shownInsert,
		closeInsert,
		insertCommentAt: insertComment,
		insertResourceAt: (shownIndex, typeText) => {
			const gap = getInsertionGap(blocks, indexOf(shownIndex));

			insertResource(gap.key, gap.resource, typeText);
		},
		cardActionsOf,
		commentMovesOf
	};
}

/**
 * The card of a resource being inserted among the blocks.
 */
interface ResourceDraftBlocks {
	/**
	 * The blocks shown: those of the form, with the card of the resource where it is inserted.
	 */
	shown: readonly FormBlock[];

	/**
	 * The index among the blocks of the form of a block shown, or of the gap before it; the card
	 * of the resource counts as the block after it.
	 * @param shownIndex The index among the blocks shown.
	 * @returns The index among the blocks of the form.
	 */
	indexOf: (shownIndex: number) => number;

	/**
	 * The draft a block shows, while it is the card of the resource.
	 * @param blockId The key of the block.
	 * @returns The draft, or none.
	 */
	draftOf: (blockId: string) => ResourceCardDraft | undefined;
}

/**
 * Show the resource being inserted as a card among the blocks, the editing controller describing
 * it where it goes once its type is written, until the blocks of the form hold it, which ends the
 * insert.
 * @param insert What is being inserted.
 * @param blocks The blocks of the form.
 * @param closeInsert Ends the insert.
 * @returns The blocks shown and the draft.
 */
function useResourceDraft(insert: BlockInsert | undefined, blocks: readonly FormBlock[], closeInsert: () => void): ResourceDraftBlocks {
	const { editing } = useFormEditorContext();
	const resourceInsert = insert?.kind === 'resource' ? insert : undefined;
	const draftId = resourceInsert ? termToString(resourceInsert.subject) : undefined;
	const described = draftId !== undefined && blocks.some(block => block.id === draftId);

	// The editing controller describes the resource where it goes once its type row is written.
	useEffect(() => {
		return resourceInsert && editing ? editing.addResourceDraft({ subject: resourceInsert.subject, position: resourceInsert.position }) : undefined;
	}, [resourceInsert, editing]);

	// The insert ends as the block of the resource takes the place of the card, before it is drawn.
	useLayoutEffect(() => {
		if (described) {
			closeInsert();
		}
	}, [described, closeInsert]);

	const draft = useMemo<ResourceCardDraft | undefined>(() => resourceInsert && { typeText: resourceInsert.typeText, onGiveUp: closeInsert }, [resourceInsert, closeInsert]);

	return useMemo(() => {
		const at = resourceInsert && !described ? _draftIndexOf(blocks, resourceInsert.key) : -1;

		if (!resourceInsert || at < 0 || !draftId) {
			return { shown: blocks, indexOf: (index: number) => index, draftOf: () => undefined };
		}

		const label = getLocalPartAndQuery(resourceInsert.subject.value);
		const block: FormBlock = { kind: 'resource', id: draftId, resource: { ...getDraftCardHeader(resourceInsert.subject, label), propertyCount: 0 } };

		return {
			shown: [...blocks.slice(0, at), block, ...blocks.slice(at)],
			indexOf: (index: number) => index > at ? index - 1 : index,
			draftOf: (blockId: string) => blockId === draftId ? draft : undefined
		};
	}, [blocks, resourceInsert, described, draftId, draft]);
}

/**
 * The index the card of a resource being inserted stands at among the blocks.
 * @param blocks The blocks of the form.
 * @param key The key of the block it stands before, or {@link END_OF_DOCUMENT}.
 * @returns The index; `-1` where the block is gone.
 */
function _draftIndexOf(blocks: readonly FormBlock[], key: string): number {
	return key === END_OF_DOCUMENT ? blocks.length : blocks.findIndex(block => block.id === key);
}

/**
 * The index of the first block of a resource with the comments above it: a resource added above it
 * goes above them, so they stay with it.
 * @param blocks The blocks.
 * @param index The index of the block of the resource.
 * @returns The index of its first comment, or of the resource itself.
 */
function _groupStart(blocks: readonly FormBlock[], index: number): number {
	let start = index;

	while (start > 0 && _isRunAbove(blocks[start - 1], blocks[index])) {
		start--;
	}

	return start;
}

/**
 * The resource of a block of a resource.
 * @param blocks The blocks.
 * @param index The index of the block.
 * @returns The resource.
 */
function _subjectAt(blocks: readonly FormBlock[], index: number): NamedNode | BlankNode | undefined {
	const block = blocks[index];

	return block.kind === 'resource' ? block.resource.subject : undefined;
}

/**
 * Indicate whether a block is a run of the comments above the resource of another block.
 * @param block The block.
 * @param resource The block of the resource.
 * @returns `true` when it is.
 */
function _isRunAbove(block: FormBlock, resource: FormBlock): block is CommentFormBlock {
	return block.kind === 'comment' && block.anchor.kind === 'resource' && resource.kind === 'resource' && block.anchor.subject.equals(resource.resource.subject);
}
