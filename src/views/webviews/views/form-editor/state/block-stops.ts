/**
 * A place in the list of the blocks of the form that Ctrl+↑ and Ctrl+↓ put the focus on: the
 * insertion point before a block, or after the last, and a block, a comment or a card.
 */
export type BlockStop = { kind: 'gap'; index: number } | { kind: 'block'; index: number };

/**
 * The stop before or after another, in the order the list shows them: an insertion point, a block,
 * an insertion point, a block, and so on, the last insertion point after the last block. Where the
 * form adds no blocks, the insertion points take no focus, and the walk goes from block to block.
 * @param count The number of blocks.
 * @param from The stop that has the focus; none for the header of the form above the list.
 * @param step `1` for the stop after, `-1` for the stop before.
 * @param withGaps Whether the insertion points are stops.
 * @returns The stop; none past the first or the last.
 */
export function getNextBlockStop(count: number, from: BlockStop | undefined, step: 1 | -1, withGaps: boolean): BlockStop | undefined {
	let position = from ? _positionOf(from) : -1;

	do {
		position += step;
	} while (!withGaps && position % 2 === 0 && position >= 0 && position <= 2 * count);

	if (position < 0 || position > 2 * count) {
		return undefined;
	}

	return position % 2 === 0 ? { kind: 'gap', index: position / 2 } : { kind: 'block', index: (position - 1) / 2 };
}

/**
 * The position of a stop among all of them: the even ones the insertion points, the odd ones the
 * blocks.
 * @param stop The stop.
 * @returns The position.
 */
function _positionOf(stop: BlockStop): number {
	return stop.kind === 'gap' ? 2 * stop.index : 2 * stop.index + 1;
}
