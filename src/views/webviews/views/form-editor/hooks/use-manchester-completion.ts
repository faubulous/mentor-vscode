import { useState } from 'react';
import { TermSearchStatement, TermSearchTargetType } from '../form-editor-model';
import { getCompletionItems, getCompletionSearchText, getCompletionTargetType, getNameCompletion, ManchesterCompletionItem } from '../state/manchester-completion-items';
import { ClassExpressionAnswer } from './use-class-expression-read';
import { useTermOptions } from './use-term-options';

/**
 * The completion of a text of class expressions: the items offered at the caret, the one the
 * arrows stand on, and what picking one makes of the text.
 */
export interface ManchesterCompletionState {
	/**
	 * The items offered, in order; none while the list is closed.
	 */
	items: readonly ManchesterCompletionItem[];

	/**
	 * The index of the item the arrows stand on.
	 */
	active: number;

	/**
	 * Move the arrows to an item.
	 * @param index The index of the item.
	 */
	setActive: (index: number) => void;

	/**
	 * Open the list, on its first item, or close it.
	 * @param open Whether the list is open.
	 */
	setOpen: (open: boolean) => void;

	/**
	 * The text with an item written in place of what is typed at the caret, followed by a space at
	 * the end of the text, where the caret goes after it and where the item stands in it.
	 * @param item The item.
	 * @returns The text, the caret and the range of the item, or `undefined` while nothing is offered.
	 */
	written: (item: ManchesterCompletionItem) => { text: string; caret: number; range: { start: number; end: number } } | undefined;
}

/**
 * The keywords and names that may be written at the caret of a text of class expressions, while
 * the list of them is open: the keywords the host read as fitting there, and the terms of the
 * kinds it expects, searched for what is typed at the caret and named in the Manchester syntax. A
 * text of names only is searched at once, for the value at the caret, without waiting for the host.
 * @param text The text.
 * @param caret Where the caret stands.
 * @param answer What the host read the text as, for the text it is for.
 * @param statement The statement the text is of.
 * @param namesOf The type of terms offered where the text takes names only, without keywords; the
 * kinds the host expects where absent.
 * @returns The completion.
 */
export function useManchesterCompletion(text: string, caret: number, answer: ClassExpressionAnswer | undefined, statement: TermSearchStatement | undefined, namesOf?: TermSearchTargetType): ManchesterCompletionState {
	const [open, setOpenState] = useState(false);
	const [active, setActive] = useState(0);
	const read = open && !namesOf && answer?.text === text && answer.caret === caret ? answer.read.completion : undefined;
	const completion = open && namesOf ? getNameCompletion(text, caret, namesOf) : read;
	const typed = completion ? text.slice(completion.range.start, completion.range.end) : '';
	const targetType = namesOf ?? getCompletionTargetType(completion);
	const terms = useTermOptions(targetType, getCompletionSearchText(typed), completion !== undefined, statement, true);
	const items = completion ? getCompletionItems(completion, typed, terms) : [];

	const setOpen = (next: boolean): void => {
		setOpenState(next);
		setActive(0);
	};

	const written = (item: ManchesterCompletionItem): { text: string; caret: number; range: { start: number; end: number } } | undefined => {
		if (!completion) {
			return undefined;
		}

		const after = text.slice(completion.range.end);
		const inserted = after === '' ? `${item.insert} ` : item.insert;

		const start = completion.range.start;

		return { text: text.slice(0, start) + inserted + after, caret: start + inserted.length, range: { start, end: start + item.insert.length } };
	};

	return { items, active, setActive, setOpen, written };
}
