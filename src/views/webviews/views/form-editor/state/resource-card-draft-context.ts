import { createContext, useContext } from 'react';

/**
 * The card of a resource the document does not describe yet: its type row with the focus, which
 * describes the resource once a type is written, and nothing else to edit until then.
 */
export interface ResourceCardDraft {
	/**
	 * The text the type field starts with, such as the type an insert menu item stands for.
	 */
	typeText?: string;

	/**
	 * Gives the resource up: the card is left without a type, or Escape is pressed in it.
	 */
	onGiveUp: () => void;

	/**
	 * Keeps the draft while a row writes what was typed into it, as the type row does when the
	 * focus leaves it, so that the card does not give the resource up before its type is written.
	 * @param writing Settles once the row has written, with whether nothing is left unwritten.
	 */
	holdWhile?: (writing: Promise<boolean>) => void;
}

/**
 * The draft the rows of a card belong to, while the card shows a resource the document does not
 * describe yet.
 */
export const ResourceCardDraftContext = createContext<ResourceCardDraft | undefined>(undefined);

/**
 * The draft the rows of a card belong to.
 * @returns The draft; none for a resource the document describes.
 */
export function useResourceCardDraft(): ResourceCardDraft | undefined {
	return useContext(ResourceCardDraftContext);
}
