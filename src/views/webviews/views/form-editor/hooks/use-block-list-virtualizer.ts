import { Range, Virtualizer, defaultRangeExtractor, measureElement, useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BlockSizeClass, BlockSizeStats, SizedBlock } from '../state/block-size-stats';
import { FormBlock } from '../state/form-block';
import { ResourceCardStates } from '../state/resource-card-states';

/**
 * How far past the viewport the rows are drawn ahead of a scroll, in heights of the viewport. The
 * compositor scrolls on its own and shows a drawn frame only a few frames later, by which time a
 * fast scroll has moved on by more than the viewport: rows drawn only around the viewport would
 * leave it blank.
 */
const SCROLL_AHEAD_VIEWPORTS = 2;

/**
 * One row of the virtualized block list.
 */
interface BlockListItem {
	/**
	 * The index of the block.
	 */
	index: number;

	/**
	 * The identifier of the block.
	 */
	blockId: string;

	/**
	 * The offset of the row from the top of the list.
	 */
	offset: number;

	/**
	 * The height of the row, measured or estimated.
	 */
	size: number;
}

/**
 * The part of the list the rows of the window cover, and the height its rows typically have.
 */
export interface DrawnSpan {
	/**
	 * The offset of the top of the first row from the top of the list.
	 */
	start: number;

	/**
	 * The offset of the bottom of the last row from the top of the list.
	 */
	end: number;

	/**
	 * The median height of the rows, which is that of a collapsed card where most cards are.
	 */
	rowHeight: number;
}

/**
 * The visible window of the block list.
 */
export interface BlockListWindow {
	/**
	 * The rows to render.
	 */
	items: BlockListItem[];

	/**
	 * The height of the whole list.
	 */
	totalSize: number;

	/**
	 * The first and last block in the window.
	 */
	visibleRange: { startIndex: number; endIndex: number };

	/**
	 * The part of the list the rows of the window cover; none while no row is drawn.
	 */
	drawnSpan?: DrawnSpan;

	/**
	 * Measure the element of a row.
	 */
	measureRow: (element: HTMLElement | null) => void;

	/**
	 * Scroll the list to a row.
	 */
	scrollToIndex: (index: number, align?: 'start' | 'center' | 'auto') => void;

	/**
	 * The offset of a block from the top of the list, laid out from the measured and the estimated
	 * heights, so that the blocks never rendered have one too.
	 */
	offsetOf: (index: number) => number;

	/**
	 * The block at an offset from the top of the list, measured or estimated.
	 */
	indexAt: (offset: number) => number;
}

/**
 * Options of {@link useBlockListVirtualizer}.
 */
export interface BlockListVirtualizerOptions {
	/**
	 * The scroll container.
	 */
	scrollElement: HTMLElement | null;

	/**
	 * The blocks of the list.
	 */
	blocks: readonly FormBlock[];

	/**
	 * Which entries are open, whose height grows with their statements.
	 */
	cardStates: ResourceCardStates;

	/**
	 * Whether the collapsed entries show one line each, as the one-line view of the form has them.
	 */
	oneLine?: boolean;

	/**
	 * Rows that must stay mounted even when scrolled out, such as the row being edited.
	 */
	pinnedIds?: ReadonlySet<string>;

	/**
	 * How far the list starts below the top of the scroll content, past the header.
	 */
	scrollMargin?: number;

	/**
	 * How much of the top of the viewport the sticky bars cover, which a row scrolled to stays below.
	 */
	scrollPaddingStart?: number;

	/**
	 * How many rows beyond the viewport are rendered.
	 */
	overscan?: number;
}

/**
 * Windows the blocks of the form so that a document with thousands of resources renders only the
 * rows that are visible. Rows are keyed by block identifier rather than by index, so measured
 * heights survive a document change that inserts or removes resources.
 * @param options The list to window.
 * @returns The visible window.
 */
export function useBlockListVirtualizer(options: BlockListVirtualizerOptions): BlockListWindow {
	const { scrollElement, blocks, cardStates, oneLine = false, pinnedIds, scrollMargin = 0, scrollPaddingStart = 0, overscan = 8 } = options;

	const stats = useRef(new BlockSizeStats());
	const [estimates, setEstimates] = useState(0);
	const sizedBlocks = useMemo(() => blocks.map(block => _sizedBlockOf(block, cardStates, oneLine)), [blocks, cardStates, oneLine]);

	// The estimates are renewed with the averages of the measured blocks, so the blocks not
	// measured yet take about the room they will take; `estimates` makes the callback new then.
	const estimateSize = useCallback((index: number) => {
		const block = sizedBlocks[index];

		return block ? stats.current.estimate(block.sizeClass, block.units) : stats.current.estimate('collapsed');
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [sizedBlocks, estimates]);

	const measureSize = useSizeRecorder(sizedBlocks, stats.current, () => setEstimates(revision => revision + 1));
	const getItemKey = useCallback((index: number) => blocks[index]?.id ?? index, [blocks]);
	const scrollAhead = useScrollAhead(sizedBlocks, stats.current);

	const virtualizer = useVirtualizer({
		count: blocks.length,
		getScrollElement: () => scrollElement,
		estimateSize,
		getItemKey,
		overscan,
		rangeExtractor: scrollAhead.rangeExtractor,
		scrollMargin,
		scrollPaddingStart,
		measureElement: measureSize,
		// Rows are measured as they mount, while React commits: a synchronous render then would be
		// a render inside a render, which React refuses. The next frame shows the measured rows.
		useFlushSync: false
	});

	scrollAhead.instance.current = virtualizer;
	useForgetSizesOnChange(virtualizer, oneLine);

	const virtualItems = virtualizer.getVirtualItems();

	// The virtualizer's total already leaves out the scroll margin above the list.
	const totalSize = virtualizer.getTotalSize();

	// The offsets change with the measured heights, which the total follows.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const offsets = useMemo(() => stats.current.offsetsOf(sizedBlocks), [sizedBlocks, estimates, totalSize]);

	const items = useMemo(() => {
		// Offsets are kept relative to the list, which starts at the scroll margin.
		const result: BlockListItem[] = virtualItems.map(item => ({ index: item.index, blockId: String(item.key), offset: item.start - scrollMargin, size: item.size }));

		if (!pinnedIds?.size) {
			return result;
		}

		// Keep pinned rows mounted so that scrolling away from a row does not unmount the element
		// that holds the focus.
		const present = new Set(result.map(item => item.blockId));

		for (const [index, block] of sizedBlocks.entries()) {
			if (pinnedIds.has(block.id) && !present.has(block.id)) {
				result.push({ index, blockId: block.id, offset: offsets[index] ?? 0, size: stats.current.sizeOf(block) });
			}
		}

		return result.sort((first, second) => first.index - second.index);
	}, [virtualItems, pinnedIds, sizedBlocks, offsets, scrollMargin]);

	const visibleRange = useMemo(() => ({
		startIndex: virtualItems[0]?.index ?? 0,
		endIndex: virtualItems[virtualItems.length - 1]?.index ?? 0
	}), [virtualItems]);

	const drawnSpan = useMemo(() => _drawnSpanOf(virtualItems, scrollMargin), [virtualItems, scrollMargin]);

	const measureRow = useCallback((element: HTMLElement | null) => {
		if (element) {
			virtualizer.measureElement(element);
		}
	}, [virtualizer]);

	const scrollToIndex = useCallback((index: number, align: 'start' | 'center' | 'auto' = 'start') => {
		virtualizer.scrollToIndex(index, { align });
	}, [virtualizer]);

	const offsetOf = useCallback((index: number) => offsets[index] ?? 0, [offsets]);
	const indexAt = useCallback((offset: number) => virtualizer.getVirtualItemForOffset(offset + scrollMargin)?.index ?? 0, [virtualizer, scrollMargin]);

	return useMemo(() => ({
		items,
		totalSize,
		visibleRange,
		drawnSpan,
		measureRow,
		scrollToIndex,
		offsetOf,
		indexAt
	}), [items, totalSize, visibleRange, drawnSpan, measureRow, scrollToIndex, offsetOf, indexAt]);
}

/**
 * Measure the rows as the virtualizer does and learn from their heights: they go into the
 * statistics, and at most once a frame the estimates are renewed when the averages drifted.
 * @param sizedBlocks The blocks of the list, by the kind of their height.
 * @param stats The statistics.
 * @param onEstimatesChanged Called when the estimates were renewed.
 * @returns The measuring function the virtualizer calls for each row it measures.
 */
function useSizeRecorder(
	sizedBlocks: SizedBlock[],
	stats: BlockSizeStats,
	onEstimatesChanged: () => void
): (element: Element, entry: ResizeObserverEntry | undefined, instance: Virtualizer<HTMLElement, Element>) => number {
	const frame = useRef<number | undefined>(undefined);
	const latest = useRef({ sizedBlocks, onEstimatesChanged });

	latest.current = { sizedBlocks, onEstimatesChanged };

	useEffect(() => () => {
		if (frame.current !== undefined) {
			cancelAnimationFrame(frame.current);
		}
	}, []);

	return useCallback((element: Element, entry: ResizeObserverEntry | undefined, instance: Virtualizer<HTMLElement, Element>) => {
		const size = measureElement(element, entry, instance);
		const block = latest.current.sizedBlocks[instance.indexFromElement(element)];

		if (block) {
			stats.record(block.id, block.sizeClass, size, block.units);
		}

		if (frame.current === undefined) {
			frame.current = requestAnimationFrame(() => {
				frame.current = undefined;

				if (stats.publish()) {
					latest.current.onEstimatesChanged();
				}
			});
		}

		return size;
	}, [stats]);
}

/**
 * Draw the rows ahead of a scroll: while the list scrolls, the range reaches past the viewport in
 * the direction of the scroll by {@link SCROLL_AHEAD_VIEWPORTS} heights of the viewport, the rows
 * taking their measured or estimated heights; at rest, it reaches as far each way as the overscan.
 * @param sizedBlocks The blocks of the list, by the kind of their height.
 * @param stats The heights of the blocks.
 * @returns The range extractor for the virtualizer, and the reference the virtualizer is kept in
 * for it to read the scroll from.
 */
function useScrollAhead(sizedBlocks: SizedBlock[], stats: BlockSizeStats): { rangeExtractor: (range: Range) => number[]; instance: React.RefObject<Virtualizer<HTMLElement, Element> | undefined> } {
	const instance = useRef<Virtualizer<HTMLElement, Element>>(undefined);
	const latestBlocks = useRef(sizedBlocks);

	latestBlocks.current = sizedBlocks;

	const rangeExtractor = useCallback((range: Range): number[] => {
		const virtualizer = instance.current;
		const direction = virtualizer?.isScrolling ? virtualizer.scrollDirection : null;
		const viewport = virtualizer?.scrollElement?.clientHeight ?? 0;

		if (!direction || viewport === 0) {
			return defaultRangeExtractor(range);
		}

		const sizeOf = (index: number): number => {
			const block = latestBlocks.current[index];

			return block ? stats.sizeOf(block) : stats.estimate('collapsed');
		};

		return defaultRangeExtractor(_extendRange(range, direction === 'forward' ? 1 : -1, viewport * SCROLL_AHEAD_VIEWPORTS, sizeOf));
	}, [stats]);

	return { rangeExtractor, instance };
}

/**
 * The part of the list the rows of a window cover, and the median height of its rows.
 * @param virtualItems The rows of the window, in order.
 * @param scrollMargin How far the list starts below the top of the scroll content.
 * @returns The span, or none for a window without rows.
 */
function _drawnSpanOf(virtualItems: readonly { start: number; end: number; size: number }[], scrollMargin: number): DrawnSpan | undefined {
	if (virtualItems.length === 0) {
		return undefined;
	}

	const sizes = virtualItems.map(item => item.size).sort((first, second) => first - second);

	return {
		start: virtualItems[0].start - scrollMargin,
		end: virtualItems[virtualItems.length - 1].end - scrollMargin,
		rowHeight: Math.round(sizes[Math.floor(sizes.length / 2)])
	};
}

/**
 * Extend a range of rows in a direction until the rows added reach a height.
 * @param range The range.
 * @param step `1` to extend its end, `-1` its start.
 * @param height The height the rows added reach.
 * @param sizeOf The height of a row.
 * @returns The extended range.
 */
function _extendRange(range: Range, step: 1 | -1, height: number, sizeOf: (index: number) => number): Range {
	let index = step > 0 ? range.endIndex : range.startIndex;
	let reached = 0;

	while (reached < height && index + step >= 0 && index + step < range.count) {
		index += step;
		reached += sizeOf(index);
	}

	return step > 0 ? { ...range, endIndex: index } : { ...range, startIndex: index };
}

/**
 * Forget the heights the virtualizer measured once a setting changes the heights of the blocks
 * all at once, so the blocks not rendered take their estimates until they are measured again.
 * It forgets them before the rendered blocks are measured anew, which keeps their new heights.
 * @param virtualizer The virtualizer.
 * @param setting The setting.
 */
function useForgetSizesOnChange(virtualizer: Virtualizer<HTMLElement, Element>, setting: unknown): void {
	const previous = useRef(setting);

	useLayoutEffect(() => {
		if (previous.current !== setting) {
			previous.current = setting;
			virtualizer.measure();
		}
	}, [virtualizer, setting]);
}

/**
 * Describe a block by what its height depends on: its kind, and for an open entry its statements.
 * @param block The block.
 * @param cardStates Which entries are open.
 * @param oneLine Whether the collapsed entries show one line each.
 * @returns The block as far as its height is concerned.
 */
function _sizedBlockOf(block: FormBlock, cardStates: ResourceCardStates, oneLine: boolean): SizedBlock {
	return { id: block.id, sizeClass: _sizeClassOf(block, cardStates, oneLine), units: _unitsOf(block) };
}

/**
 * The kind of a block whose heights are alike.
 * @param block The block.
 * @param cardStates Which entries are open.
 * @param oneLine Whether the collapsed entries show one line each.
 * @returns The kind.
 */
function _sizeClassOf(block: FormBlock, cardStates: ResourceCardStates, oneLine: boolean): BlockSizeClass {
	if (block.kind === 'comment') {
		return 'comment';
	}

	if (block.resource.subject.termType === 'BlankNode' || cardStates.stateOf(block.id).open !== 'collapsed') {
		return 'open';
	}

	if (oneLine) {
		return 'line';
	}

	return block.resource.description ? 'collapsedDescribed' : 'collapsed';
}

/**
 * What the height of a block grows with: the statements of an entry, which an open entry shows.
 * @param block The block.
 * @returns The units.
 */
function _unitsOf(block: FormBlock): number {
	return block.kind === 'resource' ? Math.max(1, block.resource.propertyCount) : 1;
}
