import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, render } from '@testing-library/react';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { FormBlock } from '../state/form-block';
import { ResourceCardStates } from '../state/resource-card-states';
import { DrawnSpan, useBlockListVirtualizer } from './use-block-list-virtualizer';

/**
 * The height of the scroll container.
 */
const VIEWPORT_HEIGHT = 400;

/**
 * The height of each row.
 */
const ROW_HEIGHT = 50;

/**
 * The blocks of the list: collapsed resource cards.
 */
const BLOCKS: FormBlock[] = Array.from({ length: 500 }, (_, index) => {
	const resource = createResourceListItem(`r${index}`);

	return { kind: 'resource', id: resource.subject.value, resource };
});

/**
 * A list of rows of one height, windowed by the virtualizer in a scroll container.
 * @returns The list.
 */
function List(): React.JSX.Element {
	const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);
	const window = useBlockListVirtualizer({ scrollElement, blocks: BLOCKS, cardStates: ResourceCardStates.NONE });

	return (
		<div ref={setScrollElement} className="scroller" data-span={JSON.stringify(window.drawnSpan ?? null)} style={{ height: VIEWPORT_HEIGHT, overflow: 'auto' }}>
			<div style={{ height: window.totalSize, position: 'relative' }}>
				{window.items.map(item => (
					<div key={item.blockId} ref={window.measureRow} className="row" data-index={item.index} style={{ position: 'absolute', top: item.offset, height: ROW_HEIGHT, width: '100%' }} />
				))}
			</div>
		</div>
	);
}

/**
 * How far the rows drawn reach past the viewport above and below it.
 * @param scrollElement The scroll container.
 * @returns The heights of the rows drawn above and below the viewport.
 */
function drawnBeyond(scrollElement: HTMLElement): { above: number; below: number } {
	const view = scrollElement.getBoundingClientRect();
	const rows = Array.from(document.querySelectorAll('.row'), row => row.getBoundingClientRect());

	return {
		above: rows.filter(row => row.bottom <= view.top).reduce((sum, row) => sum + row.height, 0),
		below: rows.filter(row => row.top >= view.bottom).reduce((sum, row) => sum + row.height, 0)
	};
}

/**
 * The span the virtualizer reports the rows of its window to cover.
 * @param scrollElement The scroll container.
 * @returns The span, or none.
 */
function reportedSpan(scrollElement: HTMLElement): DrawnSpan | null {
	return JSON.parse(scrollElement.dataset.span ?? 'null');
}

/**
 * The span the rows drawn cover, from the top of the list.
 * @param scrollElement The scroll container.
 * @returns The offsets of the top of the first row and the bottom of the last.
 */
function drawnRowsSpan(scrollElement: HTMLElement): { start: number; end: number } {
	const offsets = Array.from(scrollElement.querySelectorAll<HTMLElement>('.row'), row => row.offsetTop);

	return { start: Math.min(...offsets), end: Math.max(...offsets) + ROW_HEIGHT };
}

/**
 * Scroll the list to an offset, as the user does.
 * @param scrollElement The scroll container.
 * @param offset The offset.
 */
function scrollTo(scrollElement: HTMLElement, offset: number): void {
	scrollElement.scrollTop = offset;
	scrollElement.dispatchEvent(new Event('scroll'));
}

afterEach(() => {
	cleanup();
});

describe('useBlockListVirtualizer, in a browser', () => {
	it('draws the rows two viewports ahead of a scroll down, and only the overscan behind it', async () => {
		render(<List />);

		const scrollElement = document.querySelector<HTMLElement>('.scroller')!;

		await vi.waitFor(() => expect(document.querySelectorAll('.row').length).toBeGreaterThan(0));

		expect(drawnBeyond(scrollElement).below).toBeLessThanOrEqual(10 * ROW_HEIGHT);

		scrollTo(scrollElement, 2000);

		await vi.waitFor(() => expect(drawnBeyond(scrollElement).below).toBeGreaterThanOrEqual(2 * VIEWPORT_HEIGHT));
		expect(drawnBeyond(scrollElement).above).toBeLessThanOrEqual(10 * ROW_HEIGHT);
	});

	it('reports the span the rows drawn cover, and the height of a row', async () => {
		render(<List />);

		const scrollElement = document.querySelector<HTMLElement>('.scroller')!;

		scrollTo(scrollElement, 5000);

		await vi.waitFor(() => expect(reportedSpan(scrollElement)?.start).toBeGreaterThan(0));
		await vi.waitFor(() => expect(reportedSpan(scrollElement)).toEqual({ ...drawnRowsSpan(scrollElement), rowHeight: ROW_HEIGHT }));
	});

	it('draws the rows two viewports ahead of a scroll up', async () => {
		render(<List />);

		const scrollElement = document.querySelector<HTMLElement>('.scroller')!;

		await vi.waitFor(() => expect(document.querySelectorAll('.row').length).toBeGreaterThan(0));
		scrollTo(scrollElement, 10000);
		await vi.waitFor(() => expect(drawnBeyond(scrollElement).below).toBeGreaterThan(0));
		await new Promise(resolve => setTimeout(resolve, 300));

		scrollTo(scrollElement, 9000);

		await vi.waitFor(() => expect(drawnBeyond(scrollElement).above).toBeGreaterThanOrEqual(2 * VIEWPORT_HEIGHT));
	});
});
