import type { ManchesterSyntaxToken, TextRange } from '@faubulous/mentor-rdf-parsers';

/**
 * A character a name is written with, which tells where a word of a text starts and ends.
 */
const NAME_CHARACTER = /[\p{L}\p{N}_\-.:]/u;

/**
 * A character a label shown without quotes cannot hold: one that ends a name, a value or a line.
 */
const UNSAFE_CHARACTER = /[,()'"<>{}[\]\\\r\n\t]/;

/**
 * The run of characters a word of a text starts with, up to a space or a character that ends it.
 */
const FIRST_WORD = /^[^\s,()'"<>{}[\]]+/;

/**
 * A text in the Manchester syntax as the reader reads it, the labels of several words quoted, with
 * the offsets of the text it was quoted from, the text as it is shown.
 */
export interface QuotedText {
	/**
	 * The text, the labels of several words quoted.
	 */
	text: string;

	/**
	 * The offset in the shown text of an offset in the quoted text.
	 * @param offset The offset in the quoted text.
	 * @returns The offset in the shown text.
	 */
	shownOffsetOf(offset: number): number;

	/**
	 * The offset in the quoted text of an offset in the shown text.
	 * @param offset The offset in the shown text.
	 * @returns The offset in the quoted text.
	 */
	quotedOffsetOf(offset: number): number;
}

/**
 * Shows the labels of several words in a Manchester text without the quotes the syntax writes
 * them in, as the form editor shows them, and quotes them again before the text is read: a known
 * label is found where a word starts, the longest first, and ends where a word ends. A label that
 * holds a character that ends a name or a value keeps its quotes.
 */
export class ManchesterLabelQuoting {
	/**
	 * The labels of several words, by their first word, the longest first.
	 */
	private readonly _labels = new Map<string, string[]>();

	/**
	 * Index the labels that are shown without quotes.
	 * @param labels The labels of the entities the text may name; those of one word are left out.
	 */
	constructor(labels: Iterable<string>) {
		for (const label of labels) {
			if (!/\s/.test(label) || !isShownUnquoted(label)) {
				continue;
			}

			const first = label.slice(0, label.indexOf(' '));
			const candidates = this._labels.get(first) ?? [];

			candidates.push(label);
			this._labels.set(first, candidates);
		}

		for (const candidates of this._labels.values()) {
			candidates.sort((first, second) => second.length - first.length);
		}
	}

	/**
	 * Quote the labels of several words a shown text holds, outside quotes and IRIs.
	 * @param text The shown text.
	 * @returns The quoted text, with the offsets of the shown text.
	 */
	quote(text: string): QuotedText {
		const output: string[] = [];
		// The shown offset of each character of the quoted text, and of its end.
		const shown: number[] = [];
		// The offsets of the quotes put around labels in the quoted text.
		const inserted = new Set<number>();
		let at = 0;

		const copy = (end: number): void => {
			for (; at < end; at++) {
				output.push(text[at]);
				shown.push(at);
			}
		};

		while (at < text.length) {
			const character = text[at];

			if (character === '\'' || character === '"') {
				copy(_closingQuoteAfter(text, at) + 1);
			} else if (character === '<') {
				copy(_endOf(text, at, '>') + 1);
			} else {
				const label = _startsWord(text, at) ? this._labelAt(text, at) : undefined;

				if (label) {
					inserted.add(output.length);
					output.push('\'');
					shown.push(at);
					copy(at + label.length);
					inserted.add(output.length);
					output.push('\'');
					shown.push(at);
				} else {
					copy(at + 1);
				}
			}
		}

		shown.push(text.length);

		return _quotedText(output.join(''), shown, inserted);
	}

	/**
	 * The longest label of several words that starts at an offset of a text and ends a word there.
	 * @param text The text.
	 * @param at The offset, where a word starts.
	 * @returns The label, or `undefined` where none is.
	 */
	private _labelAt(text: string, at: number): string | undefined {
		const first = FIRST_WORD.exec(text.slice(at))?.[0];
		const candidates = first ? this._labels.get(first) : undefined;

		return candidates?.find(label => text.startsWith(label, at) && !NAME_CHARACTER.test(text[at + label.length] ?? ' '));
	}
}

/**
 * Show the quoted labels of several words of a Manchester text without their quotes, and move the
 * tokens of the text with them.
 * @param text The text as the syntax writes it.
 * @param tokens The tokens of the text.
 * @returns The shown text and its tokens.
 */
export function unquoteLabels<T extends ManchesterSyntaxToken>(text: string, tokens: readonly T[]): { text: string; tokens: T[] } {
	const quotes = new Set<number>();

	for (const token of tokens) {
		const name = text.slice(token.range.start, token.range.end);

		if (token.kind === 'entity' && name.length > 2 && name.startsWith('\'') && name.endsWith('\'') && /\s/.test(name) && isShownUnquoted(name.slice(1, -1))) {
			quotes.add(token.range.start);
			quotes.add(token.range.end - 1);
		}
	}

	const shownOf = (offset: number): number => offset - [...quotes].filter(quote => quote < offset).length;
	const shown = Array.from(text).filter((_, index) => !quotes.has(index)).join('');

	return { text: shown, tokens: tokens.map(token => ({ ...token, range: _rangeOf(token.range, shownOf) })) };
}

/**
 * Whether a label is shown without the quotes the syntax writes it in: it holds no character that
 * ends a name, a value or a line, and its words stand one space apart.
 * @param label The label.
 * @returns `true` where it is shown so.
 */
export function isShownUnquoted(label: string): boolean {
	return label.trim() === label && !/\s\s/.test(label) && !UNSAFE_CHARACTER.test(label);
}

/**
 * Move a range by a map of offsets.
 * @param range The range.
 * @param map The map.
 * @returns The range moved.
 */
function _rangeOf(range: TextRange, map: (offset: number) => number): TextRange {
	return { start: map(range.start), end: map(range.end) };
}

/**
 * Whether a word starts at an offset of a text: no character of a name stands before it.
 * @param text The text.
 * @param at The offset.
 * @returns `true` where a word starts.
 */
function _startsWord(text: string, at: number): boolean {
	return NAME_CHARACTER.test(text[at]) && (at === 0 || !NAME_CHARACTER.test(text[at - 1]));
}

/**
 * The offset of the quote that closes a quoted name or literal, past the characters escaped in it.
 * @param text The text.
 * @param at The offset of the opening quote.
 * @returns The offset of the closing quote, or of the last character where none closes it.
 */
function _closingQuoteAfter(text: string, at: number): number {
	const quote = text[at];

	for (let index = at + 1; index < text.length; index++) {
		if (text[index] === '\\') {
			index++;
		} else if (text[index] === quote) {
			return index;
		}
	}

	return text.length - 1;
}

/**
 * The offset of a character that ends a part of a text, as `>` ends an IRI.
 * @param text The text.
 * @param at The offset the part starts at.
 * @param end The character.
 * @returns Its offset, or that of the last character where none ends the part.
 */
function _endOf(text: string, at: number, end: string): number {
	const index = text.indexOf(end, at + 1);

	return index < 0 ? text.length - 1 : index;
}

/**
 * The quoted text with the maps of its offsets.
 * @param text The quoted text.
 * @param shown The shown offset of each character of the quoted text, and of its end.
 * @param inserted The offsets of the quotes put around labels.
 * @returns The quoted text.
 */
function _quotedText(text: string, shown: readonly number[], inserted: ReadonlySet<number>): QuotedText {
	return {
		text,
		shownOffsetOf: offset => shown[Math.max(0, Math.min(offset, shown.length - 1))],
		// The first character shown at or after the offset that is no quote put around a label, so
		// an offset at the start of a label stands inside its quotes.
		quotedOffsetOf: offset => {
			const index = shown.findIndex((candidate, position) => candidate >= offset && !inserted.has(position));

			return index < 0 ? text.length : index;
		}
	};
}
