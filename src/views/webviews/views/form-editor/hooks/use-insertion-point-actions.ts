import { RefObject } from 'react';
import { InsertionPointActions } from '../components/insertion-point';
import { ResourceCardPlaceActions } from '../components/resource-card';
import { FormBlock, getNextResourceIndex } from '../state/form-block';
import { useFormEditorContext } from '../state/form-editor-context';
import { BlockPlaces } from './use-block-places';
import { runFormEditorCommand } from './use-form-editor-command';

/**
 * The commands of the insertion points of a list of blocks and of the cards beside them.
 */
export interface InsertionPointMenus {
	/**
	 * The commands of the menu of the insertion point before a block, or after the last one.
	 * @param index The place of the block among the blocks shown, or their number for the end.
	 * @returns The commands.
	 */
	gapActionsOf: (index: number) => InsertionPointActions;

	/**
	 * What the card of a block does with its place: Insert Above… and Insert Below… open the menu
	 * of the insertion point on that side of the card.
	 * @param index The place of the block among the blocks shown.
	 * @returns The actions, or `undefined` where the card has no place to act on.
	 */
	cardActionsOf: (index: number) => ResourceCardPlaceActions | undefined;
}

/**
 * Keep the commands of the insertion points of a list of blocks: Reveal in Editor, which shows
 * where the resource after a gap is written, or the end of the document, Insert Resource, Insert
 * Comment and Paste; and the Insert commands of the cards, which open those menus.
 * @param places The places of the blocks.
 * @param version The version of the document the blocks are of.
 * @param listRef Holds the list, whose blocks start with their insertion points.
 * @param endRef Holds the end of the list, which holds the last insertion point.
 * @returns The commands.
 */
export function useInsertionPointActions(places: BlockPlaces, version: number, listRef: RefObject<HTMLElement | null>, endRef: RefObject<HTMLElement | null>): InsertionPointMenus {
	const { onRevealInTextEditor, onRevealOffset } = useFormEditorContext();
	const blocks = places.shown;

	const revealAt = (index: number): (() => void) | undefined => {
		const block = _resourceAfter(blocks, index);

		if (!block) {
			return onRevealOffset && (() => onRevealOffset(version));
		}

		const position = block.resource.position;

		return position && onRevealInTextEditor ? () => onRevealInTextEditor(position) : undefined;
	};

	const openGapMenu = (index: number): void => {
		const gap = index < blocks.length
			? listRef.current?.querySelector(`.form-block[data-index="${index}"] > .insertion-point`)
			: endRef.current?.querySelector('.insertion-point');

		runFormEditorCommand('openMenu', gap ?? null);
	};

	return {
		gapActionsOf: index => ({
			revealInEditor: revealAt(index),
			insertResource: () => places.insertResourceAt(index),
			insertComment: () => places.insertCommentAt(index),
			paste: () => places.pasteAt(index)
		}),
		cardActionsOf: index => {
			const actions = places.cardActionsOf(index);

			return actions && { ...actions, insertAbove: () => openGapMenu(index), insertBelow: () => openGapMenu(index + 1) };
		}
	};
}

/**
 * The first resource after a gap among the blocks shown.
 * @param blocks The blocks shown.
 * @param index The place of the block the gap stands before.
 * @returns The block of the resource, or `undefined` where none follows.
 */
function _resourceAfter(blocks: readonly FormBlock[], index: number): Extract<FormBlock, { kind: 'resource' }> | undefined {
	const next = getNextResourceIndex(blocks, index - 1, 1);
	const block = next === undefined ? undefined : blocks[next];

	return block?.kind === 'resource' ? block : undefined;
}
