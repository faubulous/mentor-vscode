import { BlankNode, NamedNode } from '@rdfjs/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EditOperation } from '@src/services/editing/edit-operation';
import { CommentFormBlock, FormBlock, getNextResourceIndex } from '../state/form-block';
import { useFormEditorContext } from '../state/form-editor-context';
import { getNewResourceIri } from '../state/new-resource-iri';
import { NewResourcePosition } from '../state/new-resource-writer';
import { OperationWriter } from '../state/operation-writer';
import { ResourceCardPlaceActions } from '../components/resource-card';

/**
 * The key of the place after the last block of the list.
 */
export const END_OF_DOCUMENT = 'end';

/**
 * What is being inserted among the blocks of the form: a comment of its own or a resource, at the
 * place above a block, or at the end of the list.
 */
export type BlockInsert =
	| { kind: 'comment'; key: string }
	| { kind: 'resource'; key: string; subject: NamedNode; position: NewResourcePosition };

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
	 * Add a resource at the end of the document.
	 */
	addResourceAtEnd: () => void;

	/**
	 * Add a comment at the end of the document.
	 */
	addCommentAtEnd: () => void;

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
 * comments of their own. A block that moves keeps the focus where it was. Where the form cannot
 * write the document, or a filter hides blocks whose places count, nothing is added or moved.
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

	const insertResource = (key: string, position: NewResourcePosition): void => {
		setInsert({ kind: 'resource', key, subject: getNewResourceIri(namespaces, resources ?? []), position });
	};

	const move = (subject: NamedNode | BlankNode, operation: EditOperation): void => {
		focused.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		editing?.requestWrite(new OperationWriter(subject, version, [operation]));
	};

	const cardActionsOf = (index: number): ResourceCardPlaceActions | undefined => {
		const block = blocks[index];

		if (!writable || block?.kind !== 'resource') {
			return undefined;
		}

		const subject = block.resource.subject;
		const next = getNextResourceIndex(blocks, index, 1);

		return {
			onInsertResource: placement => placement === 'above'
				? insertResource(blocks[_groupStart(blocks, index)].id, subject)
				: next === undefined ? insertResource(END_OF_DOCUMENT, undefined) : insertResource(blocks[_groupStart(blocks, next)].id, _subjectAt(blocks, next)),
			onComment: () => setInsert({ kind: 'comment', key: block.id }),
			onMoveUp: getNextResourceIndex(blocks, index, -1) !== undefined ? () => move(subject, { op: 'moveResource', subject, direction: 'up' }) : undefined,
			onMoveDown: next !== undefined ? () => move(subject, { op: 'moveResource', subject, direction: 'down' }) : undefined
		};
	};

	const commentMovesOf = (index: number): CommentMoves => {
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
		writable,
		insert: writable ? insert : undefined,
		closeInsert,
		addResourceAtEnd: () => insertResource(END_OF_DOCUMENT, undefined),
		addCommentAtEnd: () => setInsert({ kind: 'comment', key: END_OF_DOCUMENT }),
		cardActionsOf,
		commentMovesOf
	};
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
