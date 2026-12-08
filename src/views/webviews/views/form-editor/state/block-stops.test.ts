import { describe, expect, it } from 'vitest';
import { BlockStop, getNextBlockStop } from './block-stops';

/**
 * Walk all stops of a list from the header down, or from the last stop up.
 * @param count The number of blocks.
 * @param step The direction.
 * @param withGaps Whether the insertion points are stops.
 * @returns The stops, in the order they are visited.
 */
function walk(count: number, step: 1 | -1, withGaps: boolean): BlockStop[] {
	const stops: BlockStop[] = [];
	let stop = getNextBlockStop(count, step > 0 ? undefined : { kind: 'block', index: count }, step, withGaps);

	while (stop) {
		stops.push(stop);
		stop = getNextBlockStop(count, stop, step, withGaps);
	}

	return stops;
}

describe('getNextBlockStop', () => {
	it('walks from the header over an insertion point before, between and after the blocks', () => {
		expect(walk(2, 1, true)).toEqual([
			{ kind: 'gap', index: 0 },
			{ kind: 'block', index: 0 },
			{ kind: 'gap', index: 1 },
			{ kind: 'block', index: 1 },
			{ kind: 'gap', index: 2 }
		]);
	});

	it('walks up the same stops in reverse, ending at the first insertion point', () => {
		expect(walk(2, -1, true)).toEqual(walk(2, 1, true).reverse());
		expect(getNextBlockStop(2, { kind: 'gap', index: 0 }, -1, true)).toBeUndefined();
	});

	it('goes from block to block where the insertion points take no focus', () => {
		expect(walk(2, 1, false)).toEqual([{ kind: 'block', index: 0 }, { kind: 'block', index: 1 }]);
		expect(getNextBlockStop(2, { kind: 'block', index: 0 }, -1, false)).toBeUndefined();
	});

	it('has only the insertion point for an empty list', () => {
		expect(walk(0, 1, true)).toEqual([{ kind: 'gap', index: 0 }]);
		expect(walk(0, 1, false)).toEqual([]);
	});
});
