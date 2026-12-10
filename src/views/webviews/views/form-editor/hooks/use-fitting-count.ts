import { RefObject, useLayoutEffect, useState } from 'react';

/**
 * Follow how many of the items of a row fit into it whole: the row wraps its items onto lines of
 * which it shows the first, and the items that fit are those on its first line, none if the first
 * item alone is wider than the row. Measured again whenever the row is resized, and whenever the
 * given value changes.
 * @param rowRef The row, whose children are the items.
 * @param content What the row shows, which may change what fits.
 * @returns The number of items, from the first, that fit.
 */
export function useFittingCount(rowRef: RefObject<HTMLElement | null>, content: unknown): number {
	const [count, setCount] = useState(0);

	useLayoutEffect(() => {
		const row = rowRef.current;

		if (!row) {
			return;
		}

		const measure = (): void => setCount(_fittingCountOf(row));

		measure();

		if (typeof ResizeObserver === 'undefined') {
			return;
		}

		const observer = new ResizeObserver(measure);

		observer.observe(row);

		return () => observer.disconnect();
	}, [rowRef, content]);

	return count;
}

/**
 * Count the items on the first line of a row that wraps them, none if the first is wider than the
 * row.
 * @param row The row.
 * @returns The number of items.
 */
function _fittingCountOf(row: HTMLElement): number {
	const items = Array.from(row.children) as HTMLElement[];

	if (items.length === 0 || items[0].offsetWidth > row.clientWidth) {
		return 0;
	}

	const top = items[0].offsetTop;
	const index = items.findIndex(item => item.offsetTop !== top);

	return index < 0 ? items.length : index;
}
