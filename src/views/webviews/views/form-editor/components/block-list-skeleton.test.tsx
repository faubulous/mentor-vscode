// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { BlockListSkeleton, BlockListSkeletonProps } from './block-list-skeleton';

/**
 * Render a skeleton.
 * @param props The properties of the skeleton.
 * @returns The element of the skeleton, if any.
 */
function renderSkeleton(props: BlockListSkeletonProps): HTMLElement | null {
	const { container } = render(<BlockListSkeleton {...props} />);

	return container.querySelector<HTMLElement>('.block-list-skeleton');
}

afterEach(() => {
	cleanup();
});

describe('BlockListSkeleton', () => {
	it('draws nothing without height or without the height of a card', () => {
		expect(renderSkeleton({ top: 0, height: 0, rowHeight: 44, endsOnRows: true })).toBeNull();
		expect(renderSkeleton({ top: 0, height: 400, rowHeight: 0, endsOnRows: false })).toBeNull();
	});

	it('starts the cards below the rows drawn on its top edge', () => {
		const skeleton = renderSkeleton({ top: 1000, height: 5000, rowHeight: 44, endsOnRows: false })!;

		expect(skeleton.style.top).toBe('1000px');
		expect(skeleton.style.height).toBe('5000px');
		expect(skeleton.style.getPropertyValue('--skeleton-row')).toBe('44px');
		expect(skeleton.style.getPropertyValue('--skeleton-phase')).toBe('0px');
	});

	it('ends the cards above the rows drawn on its bottom edge', () => {
		const skeleton = renderSkeleton({ top: 0, height: 1000, rowHeight: 44, endsOnRows: true })!;

		expect(skeleton.style.getPropertyValue('--skeleton-phase')).toBe(`${1000 % 44}px`);
	});

	it('is hidden from assistive technology', () => {
		expect(renderSkeleton({ top: 0, height: 1000, rowHeight: 44, endsOnRows: false })!.getAttribute('aria-hidden')).toBe('true');
	});
});
