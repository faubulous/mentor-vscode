import { RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { createPortal } from 'react-dom';
import { useBlockListVirtualizer } from '../hooks/use-block-list-virtualizer';
import { useStickyHeight } from '../hooks/use-sticky-height';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { FormBlock, getNextResourceIndex } from '../state/form-block';
import { ResourceCardStates } from '../state/resource-card-states';
import { getNewCommentTarget, NewCommentPosition } from '../state/comment-editor';
import { DocumentSubject } from '../hooks/use-form-blocks';
import { BlockPlaces, END_OF_DOCUMENT, useBlockPlaces } from '../hooks/use-block-places';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { FormEditorCommand } from '../form-editor-command';
import { CommentBlock } from './comment-block';
import { CommentField } from './comment-field';
import { CommentLine } from './comment-line';
import { DocumentEndActions } from './document-end-actions';
import { NewResourceCard } from './new-resource-card';
import { OverviewRuler, RulerMark } from './overview-ruler';
import { CardFocusPlace, ResourceCard } from './resource-card';

/**
 * How many rows beyond the viewport are loaded, so that scrolling does not reveal empty rows.
 */
const PREFETCH_MARGIN = 15;

/**
 * The commands that move the focus to another card, by the direction and the place the card takes
 * it at: Ctrl+Alt+↑ and Ctrl+Alt+↓ to its start, Ctrl+↓ past a card to the chevron of the next one,
 * and Ctrl+↑ past a card to the end of the previous one.
 */
const CARD_MOVES: Partial<Record<FormEditorCommand, { step: 1 | -1; place: CardFocusPlace }>> = {
	focusPreviousCard: { step: -1, place: 'start' },
	focusNextCard: { step: 1, place: 'start' },
	focusPreviousRow: { step: -1, place: 'end' },
	focusNextRow: { step: 1, place: 'chevron' }
};

/**
 * A resource to scroll to; a new request object scrolls again, even to the same resource.
 */
export interface RevealRequest {
	/**
	 * The resource.
	 */
	resource: NamedNode | BlankNode;
}

/**
 * Properties of the {@link BlockList} component.
 */
export interface BlockListProps {
	/**
	 * The blocks of the form, in order.
	 */
	blocks: FormBlock[];

	/**
	 * Supplies the statements of the resources, asked for around the viewport.
	 */
	dataService: IResourceDataService;

	/**
	 * The scroll container, supplied by the form so the header shares the same scroll.
	 */
	scrollElement: HTMLElement | null;

	/**
	 * Which entries are expanded.
	 */
	cardStates: ResourceCardStates;

	/**
	 * Rows kept mounted while off screen, such as the row holding the focus.
	 */
	pinnedIds?: ReadonlySet<string>;

	/**
	 * The resources whose writes are not done, whose cards keep their statements mounted even when
	 * collapsed.
	 */
	busyIds?: ReadonlySet<string>;

	/**
	 * Expands an entry or folds it again.
	 */
	onToggle: (resource: NamedNode | BlankNode) => void;

	/**
	 * A resource to scroll to.
	 */
	revealRequest?: RevealRequest;

	/**
	 * The element under the scrollbar of the scroll area the overview ruler is drawn into.
	 */
	rulerElement?: HTMLElement | null;

	/**
	 * Whether a filter narrows the list, which marks every entry on the ruler as a match.
	 */
	filtering?: boolean;

	/**
	 * Tells which card is under the top of the view, or none while the header is in view.
	 */
	onCurrentChange?: (blockId: string | undefined) => void;
}

/**
 * The virtualized list of the blocks of the form: resource cards and the comments between
 * them. Only the visible rows are rendered, and only the statements of the cards around the
 * viewport are requested, so a document with thousands of resources costs no more than one with
 * a screenful. Where the form can write the document and no filter hides blocks, Add resource and
 * Add comment end the list, and the menus and the keys of the cards and the comments insert
 * resources and comments above and below them and move them. Ctrl+Alt+↑ and Ctrl+Alt+↓ move the
 * focus to the previous or the next card, scrolled into view first; Ctrl+↑ and Ctrl+↓ past the
 * first or the last field of a card, or from the chevron of a collapsed one, to the last field of
 * the card before or to the chevron of the card after.
 * @param props The blocks, the scroll container and the state of the entries.
 * @returns The list.
 */
export function BlockList({ blocks, dataService, scrollElement, cardStates, pinnedIds, busyIds, onToggle, revealRequest, rulerElement, filtering, onCurrentChange }: BlockListProps): React.JSX.Element {
	const listRef = useRef<HTMLDivElement>(null);
	const endRef = useRef<HTMLDivElement>(null);
	const scrollMargin = useListPlacement(listRef, scrollElement);
	const stickyHeight = useStickyHeight(scrollElement);
	const window = useBlockListVirtualizer({ scrollElement, blocks, cardStates, pinnedIds, scrollMargin, scrollPaddingStart: stickyHeight });
	const { startIndex, endIndex } = window.visibleRange;

	usePrefetch(dataService, blocks, startIndex, endIndex);
	useRevealRequest(revealRequest, blocks, window.scrollToIndex);

	const currentId = useCurrentEntry(scrollElement, blocks, window.indexAt, scrollMargin, stickyHeight, onCurrentChange);
	const marks = useRulerMarks(blocks, window.offsetOf, window.totalSize, scrollMargin, filtering === true);
	const measureRow = useCallback((element: HTMLElement | null) => window.measureRow(element), [window]);
	const places = useBlockPlaces(blocks, dataService.version, filtering === true);
	const cardFocus = useCardFocus(blocks, window.scrollToIndex);
	const focusCard = cardFocus.focusCard;

	const handleCommand = (command: FormEditorCommand, target: Element): boolean => {
		const move = CARD_MOVES[command];

		if (!move) {
			return false;
		}

		const blockId = target.closest('[data-block-id]')?.getAttribute('data-block-id');
		const from = blockId ? blocks.findIndex(block => block.id === blockId) : endRef.current?.contains(target) ? blocks.length : -1;

		focusCard(getNextResourceIndex(blocks, from, move.step), move.place);

		return true;
	};

	useFormEditorCommand(listRef, handleCommand);
	useFormEditorCommand(endRef, handleCommand);

	return (
		<>
			<div ref={listRef} className="block-list" style={{ height: window.totalSize, position: 'relative' }}>
				{window.items.map(item => {
					const block = blocks[item.index];

					if (!block) {
						return undefined;
					}

					return (
						<div
							key={item.blockId}
							className={`form-block is-${block.kind}`}
							ref={measureRow}
							data-index={item.index}
							data-block-id={block.id}
							style={{ position: 'absolute', top: item.offset, left: 0, width: '100%' }}
						>
							{_insertedAt(places, block.id, _newCommentPositionOf(block), dataService.version)}
							{block.kind === 'resource'
								? <ResourceCard cardHeader={block.resource} dataService={dataService} expanded={cardStates.stateOf(block.id).open !== 'collapsed'} writing={busyIds?.has(block.id) === true} current={block.id === currentId} onToggle={onToggle} placeActions={places.cardActionsOf(item.index)} focusPlace={cardFocus.blockId === block.id ? cardFocus.place : undefined} onFocusTaken={cardFocus.onFocusTaken} />
								: <CommentBlock block={block} version={dataService.version} {...places.commentMovesOf(item.index)} onGoOn={() => focusCard(getNextResourceIndex(blocks, item.index, 1))} />}
						</div>
					);
				})}
			</div>
			<div ref={endRef} className="block-list-end">
				{_insertedAt(places, END_OF_DOCUMENT, undefined, dataService.version)}
				{places.writable && blocks.length > 0 && <DocumentEndActions onAddResource={places.addResourceAtEnd} onAddComment={places.addCommentAtEnd} />}
			</div>
			{rulerElement && createPortal(<OverviewRuler scrollElement={scrollElement} marks={marks} contentHeight={window.totalSize + scrollMargin} />, rulerElement)}
		</>
	);
}

/**
 * What is being inserted at the place above a block, or at the end of the list.
 * @param places What the blocks do with their places.
 * @param key The key of the block, or {@link END_OF_DOCUMENT}.
 * @param position Where a comment goes there.
 * @param version The document version the list belongs to.
 * @returns The new comment or the new resource, or nothing.
 */
function _insertedAt(places: BlockPlaces, key: string, position: NewCommentPosition, version: number): React.JSX.Element | null {
	const insert = places.insert;

	if (insert?.key !== key) {
		return null;
	}

	if (insert.kind === 'comment') {
		return _newCommentOf(position, version, places.closeInsert);
	}

	return <div className="new-resource-block"><NewResourceCard subject={insert.subject} position={insert.position} version={version} onDone={places.closeInsert} /></div>;
}

/**
 * The card asked to take the focus at its start, by moving between the cards.
 */
interface CardFocus {
	/**
	 * The block of the card, while one is asked.
	 */
	blockId?: string;

	/**
	 * Where the card is asked to take the focus.
	 */
	place: CardFocusPlace;

	/**
	 * Scrolls the block of the card into view, as the list draws only the blocks in view, and asks
	 * its card to take the focus once it is drawn.
	 * @param index The index of the block; nothing happens for none.
	 * @param place Where the card takes the focus; at its start by default.
	 */
	focusCard: (index: number | undefined, place?: CardFocusPlace) => void;

	/**
	 * Called once the card took the focus.
	 */
	onFocusTaken: () => void;
}

/**
 * Keep the card asked to take the focus at its start, by moving between the cards.
 * @param blocks The blocks.
 * @param scrollToIndex Scrolls a block into view.
 * @returns The card and what asks for it.
 */
function useCardFocus(blocks: readonly FormBlock[], scrollToIndex: (index: number) => void): CardFocus {
	const [request, setRequest] = useState<{ blockId: string; place: CardFocusPlace }>();
	const onFocusTaken = useCallback(() => setRequest(undefined), []);

	const focusCard = useCallback((index: number | undefined, place: CardFocusPlace = 'start') => {
		const block = index !== undefined ? blocks[index] : undefined;

		if (index !== undefined && block) {
			scrollToIndex(index);
			setRequest({ blockId: block.id, place });
		}
	}, [blocks, scrollToIndex]);

	return { blockId: request?.blockId, place: request?.place ?? 'start', focusCard, onFocusTaken };
}

/**
 * A comment of its own being added between the resources of the document or at its end: an empty
 * comment field with the focus, which writes the comment when it is left with text, a blank line
 * apart from what is around it, and goes when it is left.
 * @param position Where the comment is added: before a run of the comments above a resource,
 * directly above the resource, or at the end of the document when absent.
 * @param version The document version the list belongs to.
 * @param onDone Called when the field is left, written or not.
 * @returns The block of the new comment.
 */
function _newCommentOf(position: NewCommentPosition, version: number, onDone: () => void): React.JSX.Element {
	const subject = position?.subject ?? DocumentSubject;

	return (
		<CommentLine className="comment-block is-new">
			<CommentField className="comment-block-text" label="New comment" lines={[]} target={getNewCommentTarget(position)} subject={subject} card={subject} version={version} autoFocus onLeave={onDone} />
		</CommentLine>
	);
}

/**
 * Ask for the statements of every entry in and around the viewport, collapsed ones too, so an
 * entry opens with its statements at hand instead of waiting for them. The host builds the
 * statements about a resource in well under a millisecond, and the service sends each request only once.
 * @param dataService The data service.
 * @param blocks The blocks of the list.
 * @param startIndex The first block in the window.
 * @param endIndex The last block in the window.
 */
function usePrefetch(dataService: IResourceDataService, blocks: FormBlock[], startIndex: number, endIndex: number): void {
	useEffect(() => {
		const from = Math.max(0, startIndex - PREFETCH_MARGIN);
		const to = Math.min(blocks.length - 1, endIndex + PREFETCH_MARGIN);
		const needed: (NamedNode | BlankNode)[] = [];

		for (let index = from; index <= to; index++) {
			const block = blocks[index];

			if (block?.kind === 'resource' && !dataService.getCardBody(block.resource.subject)) {
				needed.push(block.resource.subject);
			}
		}

		if (needed.length > 0) {
			dataService.request(needed);
		}
	}, [startIndex, endIndex, blocks, dataService]);
}

/**
 * Follow the entry under the top of the view, below the bars that stay there: the guide word of
 * the context bar, marked in the list. None while the list starts below the top, as when the
 * header is in view.
 * @param scrollElement The scroll container.
 * @param blocks The blocks of the list.
 * @param indexAt Finds the block at an offset.
 * @param scrollMargin How far the list starts below the top of the scroll content.
 * @param stickyHeight How much of the top of the viewport the sticky bars cover.
 * @param onCurrentChange Told of the current entry.
 * @returns The identifier of the current entry.
 */
function useCurrentEntry(
	scrollElement: HTMLElement | null,
	blocks: FormBlock[],
	indexAt: (offset: number) => number,
	scrollMargin: number,
	stickyHeight: number,
	onCurrentChange: ((blockId: string | undefined) => void) | undefined
): string | undefined {
	const [current, setCurrent] = useState<string>();

	useEffect(() => {
		if (!scrollElement) {
			return;
		}

		let frame = 0;
		const update = (): void => {
			frame = 0;
			setCurrent(_entryAt(blocks, indexAt, scrollElement.scrollTop + stickyHeight - scrollMargin));
		};
		const schedule = (): void => {
			frame ||= requestAnimationFrame(update);
		};

		update();
		scrollElement.addEventListener('scroll', schedule, { passive: true });

		return () => {
			scrollElement.removeEventListener('scroll', schedule);
			cancelAnimationFrame(frame);
		};
	}, [scrollElement, blocks, indexAt, scrollMargin, stickyHeight]);

	useEffect(() => onCurrentChange?.(current), [current, onCurrentChange]);

	return current;
}

/**
 * The entry at an offset into the list: the one the offset falls in, or the first after a comment.
 * @param blocks The blocks of the list.
 * @param indexAt Finds the block at an offset.
 * @param offset The offset into the list.
 * @returns The identifier of the entry, or `undefined` above the list.
 */
function _entryAt(blocks: FormBlock[], indexAt: (offset: number) => number, offset: number): string | undefined {
	if (offset < 0 || blocks.length === 0) {
		return undefined;
	}

	for (let index = indexAt(offset); index < blocks.length; index++) {
		if (blocks[index].kind === 'resource') {
			return blocks[index].id;
		}
	}

	return undefined;
}

/**
 * The marks of the overview ruler: a tick per entry, or a match mark while filtering, and a mark
 * per comment, where each starts in the scroll content.
 * @param blocks The blocks of the list.
 * @param offsetOf Finds the offset of a block.
 * @param totalSize The height of the list, which changes with the measured sizes.
 * @param scrollMargin How far the list starts below the top of the scroll content.
 * @param filtering Whether a filter narrows the list.
 * @returns The marks.
 */
function useRulerMarks(blocks: FormBlock[], offsetOf: (index: number) => number, totalSize: number, scrollMargin: number, filtering: boolean): RulerMark[] {
	return useMemo(() => blocks.map((block, index): RulerMark => ({
		kind: block.kind === 'comment' ? 'comment' : filtering ? 'match' : 'resource',
		offset: scrollMargin + offsetOf(index)
	})),
	// The offsets change with the measured sizes, which the total size follows.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	[blocks, totalSize, scrollMargin, filtering]);
}

/**
 * Scroll the entry of a requested resource to the top of the list. The list is virtualized, so
 * the entry may not be rendered yet: the virtualizer scrolls to its row, which renders it.
 * @param request The resource to scroll to, if one was asked for.
 * @param blocks The blocks of the list.
 * @param scrollToIndex Scrolls the list to a row.
 */
function useRevealRequest(request: RevealRequest | undefined, blocks: FormBlock[], scrollToIndex: (index: number, align?: 'start' | 'center' | 'auto') => void): void {
	const handled = useRef<RevealRequest | undefined>(undefined);

	useEffect(() => {
		if (!request || handled.current === request) {
			return;
		}

		const index = blocks.findIndex(block => block.kind === 'resource' && block.resource.subject.equals(request.resource));

		// The blocks may not hold the resource yet, while a filter that left it out is being lifted.
		if (index >= 0) {
			handled.current = request;
			scrollToIndex(index, 'start');
		}
	}, [request, blocks, scrollToIndex]);
}

/**
 * Measure where the list sits in the scroll content, again whenever the content above it changes
 * size: how far below the top of the content it starts, past the header.
 * @param listRef The list.
 * @param scrollElement The scroll container.
 * @returns The offset of the list in the scroll content.
 */
function useListPlacement(listRef: RefObject<HTMLDivElement | null>, scrollElement: HTMLElement | null): number {
	const [scrollMargin, setScrollMargin] = useState(0);

	useLayoutEffect(() => {
		const list = listRef.current;
		const content = list?.parentElement;

		if (!list || !content || !scrollElement) {
			return;
		}

		const measure = (): void => {
			const listTop = list.getBoundingClientRect().top;

			setScrollMargin(Math.round(listTop - scrollElement.getBoundingClientRect().top + scrollElement.scrollTop));
		};
		const observer = new ResizeObserver(measure);

		measure();
		observer.observe(content);

		for (const child of Array.from(content.children)) {
			if (child !== list) {
				observer.observe(child);
			}
		}

		return () => observer.disconnect();
	}, [listRef, scrollElement]);

	return scrollMargin;
}

/**
 * Where a comment added in the gap above a block goes: directly above a resource for its card,
 * before the run for a comment above a resource. The comments closing the document offer none, as
 * a comment is added after them at the end of the list.
 * @param block The block.
 * @returns The position, or `undefined` where the gap offers no comment.
 */
function _newCommentPositionOf(block: FormBlock): NewCommentPosition {
	if (block.kind === 'resource') {
		return { subject: block.resource.subject };
	}

	return block.anchor.kind === 'resource' ? { subject: block.anchor.subject, run: block.anchor.run } : undefined;
}
