import { NewCommentPosition } from './comment-editor';
import { FormBlock } from './form-block';
import { NewResourcePosition } from './resource-draft';

/**
 * The key of the gap after the last block of the list, where what is inserted at the end of the
 * document stands.
 */
export const END_OF_DOCUMENT = 'end';

/**
 * The space before a block of the form, or after the last, where a comment or a resource is
 * inserted.
 */
export interface InsertionGap {
	/**
	 * The key of the block the gap stands before, or {@link END_OF_DOCUMENT}.
	 */
	key: string;

	/**
	 * Where a comment inserted at the gap is written.
	 */
	comment: NewCommentPosition;

	/**
	 * Where a resource inserted at the gap is written.
	 */
	resource: NewResourcePosition;

	/**
	 * The accessible name of the gap: the blocks it stands between, and the key that opens its menu.
	 */
	label: string;
}

/**
 * The gap before a block of the form, or after the last: a comment inserted there is written
 * before the block, as is a resource, which goes below the comments over the resource the block
 * holds, or before the run of them the block is. Among the comments after the last resource, both
 * go to the end of the document, the only place the document has for them there.
 * @param blocks The blocks of the form, in order.
 * @param index The index of the block the gap stands before; the number of blocks for the gap after
 * the last.
 * @returns The gap.
 */
export function getInsertionGap(blocks: readonly FormBlock[], index: number): InsertionGap {
	const block = blocks[index];
	const label = _labelOf(blocks[index - 1], block);

	if (!block) {
		return { key: END_OF_DOCUMENT, comment: undefined, resource: {}, label };
	}

	if (block.kind === 'resource') {
		const subject = block.resource.subject;

		return { key: block.id, comment: { subject }, resource: { before: subject, run: _runsAbove(blocks, index) }, label };
	}

	if (block.anchor.kind === 'resource') {
		const { subject, run } = block.anchor;

		return { key: block.id, comment: { subject, run }, resource: { before: subject, run }, label };
	}

	return { key: block.id, comment: undefined, resource: {}, label };
}

/**
 * The number of the runs of comments over the resource of a block, which stand right above it.
 * @param blocks The blocks.
 * @param index The index of the block of the resource.
 * @returns The number.
 */
function _runsAbove(blocks: readonly FormBlock[], index: number): number {
	let count = 0;

	while (blocks[index - count - 1]?.kind === 'comment') {
		count++;
	}

	return count;
}

/**
 * The accessible name of a gap between two blocks.
 * @param previous The block before the gap, if any.
 * @param next The block after the gap, if any.
 * @returns The name.
 */
function _labelOf(previous: FormBlock | undefined, next: FormBlock | undefined): string {
	const place = previous && next
		? `between ${_nameOf(previous)} and ${_nameOf(next)}`
		: next ? `before ${_nameOf(next)}` : previous ? `after ${_nameOf(previous)}` : 'here';

	return `Insert ${place}. Enter for the menu`;
}

/**
 * The name of a block in the name of a gap: the label of its resource, or that it is a comment.
 * @param block The block.
 * @returns The name.
 */
function _nameOf(block: FormBlock): string {
	return block.kind === 'resource' ? block.resource.label : 'comment';
}
