import { RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { createPortal } from 'react-dom';
import { termToString } from 'rdf-string';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { useBlockListVirtualizer } from '../hooks/use-block-list-virtualizer';
import { useStickyHeight } from '../hooks/use-sticky-height';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { BlockStop, getNextBlockStop } from '../state/block-stops';
import { FormBlock, getNextResourceIndex } from '../state/form-block';
import { ResourceCardStates } from '../state/resource-card-states';
import { getNewCommentTarget, NewCommentPosition } from '../state/comment-editor';
import { useFormEditorContext } from '../state/form-editor-context';
import { END_OF_DOCUMENT, getInsertionGap } from '../state/insertion-gap';
import { DocumentSubject } from '../hooks/use-form-blocks';
import { BlockPlaces, useBlockPlaces } from '../hooks/use-block-places';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { FormEditorCommand } from '../form-editor-command';
import { CommentBlock } from './comment-block';
import { CommentField } from './comment-field';
import { getPrefixedNameIn } from './datatype-labels';
import { focusCardEdge } from './focus-stops';
import { InsertionPoint } from './insertion-point';
import { OverviewRuler, RulerMark } from './overview-ruler';
import { CardFocusPlace, ResourceCard } from './resource-card';

/**
 * How many rows beyond the viewport are loaded, so that scrolling does not reveal empty rows.
 */
const PREFETCH_MARGIN = 15;

/**
 * The commands that move the focus to the start of another card, by their direction: Ctrl+Alt+↑ and
 * Ctrl+Alt+↓.
 */
const CARD_MOVES: Partial<Record<FormEditorCommand, 1 | -1>> = {
	focusPreviousCard: -1,
	focusNextCard: 1
};

/**
 * The commands that move the focus to the stop before or after the one that has it, by their
 * direction: Ctrl+↑ and Ctrl+↓ past the first or the last field of a card, and from an insertion
 * point or a comment.
 */
const STOP_MOVES: Partial<Record<FormEditorCommand, 1 | -1>> = {
	focusPreviousRow: -1,
	focusNextRow: 1
};

/**
 * The parts of the block element that stand at the insertion point before the block: the point
 * and what is being inserted there.
 */
const GAP_SELECTOR = '.insertion-point, .comment-block.is-new';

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
	blocks: readonly FormBlock[];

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
export function BlockList({ blocks: formBlocks, dataService, scrollElement, cardStates, pinnedIds, busyIds, onToggle, revealRequest, rulerElement, filtering, onCurrentChange }: BlockListProps): React.JSX.Element {
	const places = useBlockPlaces(formBlocks, dataService.version, filtering === true);
	const blocks = places.shown;
	const isOpening = useDraftOpening(places, formBlocks, cardStates, onToggle);
	const listRef = useRef<HTMLDivElement>(null);
	const endRef = useRef<HTMLDivElement>(null);
	const scrollMargin = useListPlacement(listRef, scrollElement);
	const stickyHeight = useStickyHeight(scrollElement);
	const { oneLine } = useFormEditorContext();
	const window = useBlockListVirtualizer({ scrollElement, blocks, cardStates, oneLine, pinnedIds, scrollMargin, scrollPaddingStart: stickyHeight });
	const { startIndex, endIndex } = window.visibleRange;

	usePrefetch(dataService, blocks, startIndex, endIndex);
	useRevealRequest(revealRequest, blocks, window.scrollToIndex);

	useCurrentEntry(scrollElement, blocks, window.indexAt, scrollMargin, stickyHeight, onCurrentChange);

	const marks = useRulerMarks(blocks, window.offsetOf, window.totalSize, scrollMargin, filtering === true);
	const measureRow = useCallback((element: HTMLElement | null) => window.measureRow(element), [window]);
	const stopFocus = useStopFocus(blocks, window.scrollToIndex, listRef, endRef, window.items);
	const focusCard = stopFocus.focusCard;

	const handleCommand = (command: FormEditorCommand, target: Element): boolean => {
		const from = _stopOf(target, blocks, endRef.current);
		const cardStep = CARD_MOVES[command];
		const stopStep = STOP_MOVES[command];

		if (cardStep) {
			const index = from === undefined ? -1 : from.kind === 'gap' && cardStep > 0 ? from.index - 1 : from.index;

			focusCard(getNextResourceIndex(blocks, index, cardStep));

			return true;
		}

		if (!stopStep) {
			return false;
		}

		const stop = getNextBlockStop(blocks.length, from, stopStep, places.writable);

		if (stop) {
			stopFocus.focusStop(stop, stopStep);
		} else if (stopStep < 0) {
			_focusHeaderEnd(scrollElement);
		}

		return true;
	};

	// Ctrl+↓ past the end of the header goes on to the first stop of the list.
	const handleHeaderCommand = (command: FormEditorCommand, target: Element): boolean => {
		const step = STOP_MOVES[command];

		return step === 1 && target.closest('.document-header') !== null && handleCommand(command, target);
	};

	const scrollRef = useMemo(() => ({ current: scrollElement }), [scrollElement]);

	useFormEditorCommand(listRef, handleCommand);
	useFormEditorCommand(endRef, handleCommand);
	useFormEditorCommand(scrollRef, handleHeaderCommand);

	const typeTextOf = useTypeText();

	const renderGap = (index: number): React.JSX.Element => places.writable
		? <InsertionPoint label={getInsertionGap(blocks, index).label} typeTextOf={typeTextOf} onInsertComment={() => places.insertCommentAt(index)} onInsertResource={typeText => places.insertResourceAt(index, typeText)} />
		: <div className="insertion-point is-inert" />;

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
							{renderGap(item.index)}
							{_insertedAt(places, block.id, dataService.version)}
							{block.kind === 'resource'
								? <ResourceCard cardHeader={block.resource} dataService={dataService} expanded={isOpening(block.id) || cardStates.stateOf(block.id).open !== 'collapsed'} writing={busyIds?.has(block.id) === true} onToggle={onToggle} placeActions={places.cardActionsOf(item.index)} focusPlace={stopFocus.blockId === block.id ? stopFocus.place : undefined} onFocusTaken={stopFocus.onFocusTaken} draft={places.draftOf(block.id)} />
								: <CommentBlock block={block} version={dataService.version} {...places.commentMovesOf(item.index)} onGoOn={() => focusCard(getNextResourceIndex(blocks, item.index, 1))} />}
						</div>
					);
				})}
			</div>
			<div ref={endRef} className="block-list-end">
				{renderGap(blocks.length)}
				{_insertedAt(places, END_OF_DOCUMENT, dataService.version)}
			</div>
			{rulerElement && createPortal(<OverviewRuler scrollElement={scrollElement} marks={marks} contentHeight={window.totalSize + scrollMargin} />, rulerElement)}
		</>
	);
}

/**
 * The comment being inserted at the gap above a block, or at the end of the list; a resource
 * being inserted is a block of its own.
 * @param places What the blocks do with their places.
 * @param key The key of the block, or {@link END_OF_DOCUMENT}.
 * @param version The document version the list belongs to.
 * @returns The new comment, or nothing.
 */
function _insertedAt(places: BlockPlaces, key: string, version: number): React.JSX.Element | null {
	const insert = places.insert;

	return insert?.kind === 'comment' && insert.key === key ? _newCommentOf(insert.position, version, places.closeInsert) : null;
}

/**
 * Keep the card of a resource inserted among the blocks expanded once the document describes it:
 * the card of the draft is expanded, and the block of the resource takes its place, under the same
 * key, so its state opens the card before it is drawn collapsed.
 * @param places What the blocks do with their places.
 * @param formBlocks The blocks of the form.
 * @param cardStates Which entries are expanded.
 * @param onToggle Expands an entry or folds it again.
 * @returns Tells whether a card is the draft, or the block that took its place, still to be opened.
 */
function useDraftOpening(places: BlockPlaces, formBlocks: readonly FormBlock[], cardStates: ResourceCardStates, onToggle: (resource: NamedNode | BlankNode) => void): (blockId: string) => boolean {
	const opening = useRef<string>(undefined);
	const insert = places.insert;
	const draftId = insert?.kind === 'resource' ? termToString(insert.subject) : undefined;

	useLayoutEffect(() => {
		const id = opening.current;

		if (draftId) {
			opening.current = draftId;
		} else if (id) {
			opening.current = undefined;

			const block = formBlocks.find(candidate => candidate.id === id);

			if (block?.kind === 'resource' && cardStates.stateOf(id).open === 'collapsed') {
				onToggle(block.resource.subject);
			}
		}
	});

	return blockId => blockId === draftId || blockId === opening.current;
}

/**
 * Name types in the type field of a new resource as the document does: by their prefixed name
 * where it declares their namespace, by their IRI in angle brackets where not.
 * @returns Gives the text naming a type by its IRI.
 */
function useTypeText(): (iri: string) => string {
	const { namespaces } = useFormEditorContext();

	return useMemo(() => {
		const prefixedNameOf = getPrefixedNameIn(namespaces);

		return (iri: string) => prefixedNameOf(RdfDataFactory.namedNode(iri)) ?? `<${iri}>`;
	}, [namespaces]);
}

/**
 * A stop asked to take the focus, once the list draws it: an insertion point by the key of the block
 * after it, or a comment by the key of its block. A card is asked by its own property.
 */
type StopRequest = { kind: 'gap' | 'comment'; key: string };

/**
 * The stop asked to take the focus, by moving between the stops or the cards.
 */
interface StopFocus {
	/**
	 * The block of the card asked to take the focus, while one is.
	 */
	blockId?: string;

	/**
	 * Where the card is asked to take the focus.
	 */
	place: CardFocusPlace;

	/**
	 * Scrolls the block of a card into view, as the list draws only the blocks in view, and asks
	 * its card to take the focus once it is drawn.
	 * @param index The index of the block; nothing happens for none.
	 * @param place Where the card takes the focus; at its start by default.
	 */
	focusCard: (index: number | undefined, place?: CardFocusPlace) => void;

	/**
	 * Scrolls a stop into view and puts the focus on it once it is drawn: a card at its chevron when
	 * the walk goes down into it, at its end when it goes up.
	 * @param stop The stop.
	 * @param step The direction of the walk.
	 */
	focusStop: (stop: BlockStop, step: 1 | -1) => void;

	/**
	 * Called once the card took the focus.
	 */
	onFocusTaken: () => void;
}

/**
 * Keep the stop asked to take the focus, by moving between the stops or the cards, until it is
 * drawn and took it.
 * @param blocks The blocks.
 * @param scrollToIndex Scrolls a block into view.
 * @param listRef The list, which holds the blocks.
 * @param endRef The end of the list, which holds the last insertion point.
 * @param drawn The rows the list draws, which the stop is looked for among as they change.
 * @returns The stop and what asks for it.
 */
function useStopFocus(blocks: readonly FormBlock[], scrollToIndex: (index: number) => void, listRef: RefObject<HTMLElement | null>, endRef: RefObject<HTMLElement | null>, drawn: unknown): StopFocus {
	const [cardRequest, setCardRequest] = useState<{ blockId: string; place: CardFocusPlace }>();
	const [stopRequest, setStopRequest] = useState<StopRequest>();
	const onFocusTaken = useCallback(() => setCardRequest(undefined), []);

	const focusCard = useCallback((index: number | undefined, place: CardFocusPlace = 'start') => {
		const block = index !== undefined ? blocks[index] : undefined;

		if (index !== undefined && block) {
			scrollToIndex(index);
			setCardRequest({ blockId: block.id, place });
		}
	}, [blocks, scrollToIndex]);

	const focusStop = useCallback((stop: BlockStop, step: 1 | -1) => {
		const block = blocks[stop.index];

		if (stop.kind === 'block' && block?.kind === 'resource') {
			focusCard(stop.index, step > 0 ? 'chevron' : 'end');
		} else if (block) {
			scrollToIndex(stop.index);
			setStopRequest({ kind: stop.kind === 'gap' ? 'gap' : 'comment', key: block.id });
		} else {
			setStopRequest({ kind: 'gap', key: END_OF_DOCUMENT });
		}
	}, [blocks, scrollToIndex, focusCard]);

	// The stop takes the focus once the list has drawn it, which it may not have done at once.
	useLayoutEffect(() => {
		const element = stopRequest && _stopElementOf(stopRequest, listRef.current, endRef.current);

		if (element) {
			setStopRequest(undefined);
			element.focus();
		}
	}, [stopRequest, drawn, listRef, endRef]);

	return { blockId: cardRequest?.blockId, place: cardRequest?.place ?? 'start', focusCard, focusStop, onFocusTaken };
}

/**
 * The element of a stop asked to take the focus, where the list draws it.
 * @param request The stop.
 * @param list The list.
 * @param end The end of the list.
 * @returns The element, or none while the stop is not drawn.
 */
function _stopElementOf(request: StopRequest, list: HTMLElement | null, end: HTMLElement | null): HTMLElement | null {
	if (request.key === END_OF_DOCUMENT) {
		return end?.querySelector<HTMLElement>(':scope > .insertion-point:not(.is-inert)') ?? null;
	}

	const block = list?.querySelector<HTMLElement>(`:scope > [data-block-id="${CSS.escape(request.key)}"]`);

	return request.kind === 'gap'
		? block?.querySelector<HTMLElement>(':scope > .insertion-point:not(.is-inert)') ?? null
		: block?.querySelector<HTMLElement>('.comment-body[tabindex="0"]') ?? null;
}

/**
 * The stop an element of the list belongs to: the insertion point it stands at, or the block it is
 * in, a comment or a card.
 * @param target The element.
 * @param blocks The blocks.
 * @param end The end of the list.
 * @returns The stop; none outside of the list, as in the header.
 */
function _stopOf(target: Element, blocks: readonly FormBlock[], end: HTMLElement | null): BlockStop | undefined {
	if (end?.contains(target)) {
		return { kind: 'gap', index: blocks.length };
	}

	const element = target.closest('[data-block-id]');
	const index = element ? blocks.findIndex(block => block.id === element.getAttribute('data-block-id')) : -1;

	if (!element || index < 0) {
		return undefined;
	}

	const gap = target.closest(GAP_SELECTOR);

	return { kind: gap && element.contains(gap) ? 'gap' : 'block', index };
}

/**
 * Put the focus on the end of the header of the form, as Ctrl+↑ goes back from the first stop of
 * the list: the last field of its card where it is expanded, else its chevron or its title.
 * @param scrollElement The scroll container, which holds the header.
 */
function _focusHeaderEnd(scrollElement: HTMLElement | null): void {
	const header = scrollElement?.querySelector<HTMLElement>('.document-header');
	const list = header?.querySelector<HTMLElement>('.resource-card.is-expanded > .resource-card-body > .statement-list');

	if (list && focusCardEdge(list, -1)) {
		return;
	}

	header?.querySelector<HTMLElement>('.resource-card-chevron, .document-header-title-field[tabindex]')?.focus();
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
		<div className="comment-block is-new">
			<CommentField className="comment-block-text" label="New comment" lines={[]} target={getNewCommentTarget(position)} subject={subject} card={subject} version={version} autoFocus standalone onLeave={onDone} />
		</div>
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
function usePrefetch(dataService: IResourceDataService, blocks: readonly FormBlock[], startIndex: number, endIndex: number): void {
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
 */
function useCurrentEntry(
	scrollElement: HTMLElement | null,
	blocks: readonly FormBlock[],
	indexAt: (offset: number) => number,
	scrollMargin: number,
	stickyHeight: number,
	onCurrentChange: ((blockId: string | undefined) => void) | undefined
): void {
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
}

/**
 * The entry at an offset into the list: the one the offset falls in, or the first after a comment.
 * @param blocks The blocks of the list.
 * @param indexAt Finds the block at an offset.
 * @param offset The offset into the list.
 * @returns The identifier of the entry, or `undefined` above the list.
 */
function _entryAt(blocks: readonly FormBlock[], indexAt: (offset: number) => number, offset: number): string | undefined {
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
function useRulerMarks(blocks: readonly FormBlock[], offsetOf: (index: number) => number, totalSize: number, scrollMargin: number, filtering: boolean): RulerMark[] {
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
function useRevealRequest(request: RevealRequest | undefined, blocks: readonly FormBlock[], scrollToIndex: (index: number, align?: 'start' | 'center' | 'auto') => void): void {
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
