import { ManchesterExpressionData, ManchesterTokenData } from '../form-editor-model';

/**
 * What stands between two values of a text on one line: a comma and a space.
 */
const ONE_LINE_SEPARATOR = ', ';

/**
 * What stands between two values of a text in rows: a comma and the end of the line. It is as long
 * as the separator on one line, so the offsets of the values are the same in both layouts.
 */
const ROWS_SEPARATOR = ',\n';

/**
 * The text of the values of a row, as its editor shows it: the values in the Manchester syntax,
 * separated by commas, with the tokens that colour it, on one line or each value on a line of its
 * own.
 */
export interface ValueTextContent {
	/**
	 * The text.
	 */
	text: string;

	/**
	 * The tokens of the text, the commas between the values among them.
	 */
	tokens: ManchesterTokenData[];

	/**
	 * Whether each value stands on a line of its own, as it does once one value is an expression.
	 */
	rows: boolean;
}

/**
 * The text of values as they are written: each value as the Manchester syntax writes it, laid out
 * in rows where one of them is an expression, else on one line.
 * @param values The text and tokens of each value, in order.
 * @returns The text.
 */
export function getValueTextContent(values: readonly ManchesterExpressionData[]): ValueTextContent {
	const tokens: ManchesterTokenData[] = [];
	let offset = 0;

	values.forEach((value, index) => {
		if (index > 0) {
			tokens.push({ kind: 'punctuation', range: { start: offset, end: offset + 1 } });
			offset += ONE_LINE_SEPARATOR.length;
		}

		tokens.push(...value.tokens.map(token => ({ ...token, range: { start: token.range.start + offset, end: token.range.end + offset } })));
		offset += value.text.length;
	});

	return layOutValueText(values.map(value => value.text), tokens);
}

/**
 * Lay out the values of a text: in rows where one of them is an expression, else on one line.
 * @param values The text of each value, in order.
 * @param tokens The tokens of the values joined on one line, which stay where they are in rows.
 * @returns The text.
 */
export function layOutValueText(values: readonly string[], tokens: readonly ManchesterTokenData[]): ValueTextContent {
	const starts = _startsOf(values);
	const rows = values.some((value, index) => _isExpression(tokens, starts[index], starts[index] + value.length));

	return { text: values.join(rows ? ROWS_SEPARATOR : ONE_LINE_SEPARATOR), tokens: [...tokens], rows };
}

/**
 * The values the reasoner infers as they follow a text on its line: only where the text and they
 * stand on one line, and the text holds a value they follow.
 * @param content The text.
 * @param inferred The values the reasoner infers.
 * @returns The inferred values on one line, or `undefined` where they stand on a line of their own.
 */
export function getInferredTextContent(content: ValueTextContent, inferred: readonly ManchesterExpressionData[]): ValueTextContent | undefined {
	const following = inferred.length > 0 ? getValueTextContent(inferred) : undefined;

	return following && !following.rows && !content.rows && content.text !== '' ? following : undefined;
}

/**
 * What tells a text of values and the inferred values after it apart from another: their text and
 * their tokens.
 * @param content The text.
 * @param inferred The inferred values after it, if any.
 * @returns The signature.
 */
export function getValueTextSignature(content: Pick<ValueTextContent, 'text' | 'tokens'>, inferred?: ValueTextContent): string {
	const tokensOf = (tokens: ValueTextContent['tokens']): unknown[] => tokens.map(token => [token.kind, token.range.start, token.range.end, token.iri]);

	return JSON.stringify([content.text, tokensOf(content.tokens), inferred?.text, tokensOf(inferred?.tokens ?? [])]);
}

/**
 * The values of a text, as applying it reads them: the text is split at every comma and line end
 * outside brackets, quotes and IRIs, the runs of white space of each value become one space, and
 * empty values are left out.
 * @param text The text.
 * @returns The text of each value, in order.
 */
export function splitValueText(text: string): string[] {
	return _segmentsOf(text).map(segment => _normalized(segment.text)).filter(value => value !== '');
}

/**
 * Where a caret of a text stands once the text is applied: in the same value, as many characters
 * into it as stood before the caret, white space collapsed as the value is; a caret in a value
 * left out as empty stands at the end of the value before it, or at the start where none is.
 * @param text The text.
 * @param caret The offset of the caret in the text.
 * @returns The offset of the caret in the values joined, which their layout keeps.
 */
export function getAppliedValueTextCaret(text: string, caret: number): number {
	let offset = 0;
	let end = 0;

	for (const segment of _segmentsOf(text)) {
		const value = _normalized(segment.text);

		if (caret <= segment.start + segment.text.length) {
			const before = segment.text.slice(0, Math.max(0, caret - segment.start)).replace(/\s+/g, ' ').trimStart();

			return value === '' ? end : offset + Math.min(before.length, value.length);
		}

		if (value !== '') {
			end = offset + value.length;
			offset = end + ONE_LINE_SEPARATOR.length;
		}
	}

	return end;
}

/**
 * A value of a text, where it stands in the text.
 */
export interface ValueTextValue {
	/**
	 * Where the value starts in the text, after the white space before it.
	 */
	start: number;

	/**
	 * Where the value ends in the text, before the white space after it.
	 */
	end: number;

	/**
	 * The value as applying reads it, its runs of white space one space.
	 */
	text: string;
}

/**
 * The value of a text an offset stands in, as the caret does: the part between the commas and
 * line ends around it, the offset right before a comma standing in the value before the comma.
 * @param text The text.
 * @param offset The offset.
 * @returns The value, or `undefined` where the offset stands in an empty value.
 */
export function getValueTextValueAt(text: string, offset: number): ValueTextValue | undefined {
	const segment = _segmentsOf(text).find(candidate => offset <= candidate.start + candidate.text.length);
	const value = segment ? _normalized(segment.text) : '';

	if (!segment || value === '') {
		return undefined;
	}

	const leading = segment.text.length - segment.text.trimStart().length;

	return { start: segment.start + leading, end: segment.start + segment.text.trimEnd().length, text: value };
}

/**
 * Whether the character at an offset of a text is a comma that ends a value, not one inside
 * brackets, quotes or an IRI.
 * @param text The text.
 * @param offset The offset of the character.
 * @returns `true` for a comma between values.
 */
export function isValueTextSeparatorAt(text: string, offset: number): boolean {
	return text[offset] === ',' && _segmentsOf(text).some(segment => segment.start === offset + 1);
}

/**
 * Whether an offset of a text stands inside a quoted name, a string or an IRI, after its opening
 * quote or angle bracket and before its closing one.
 * @param text The text.
 * @param offset The offset.
 * @returns `true` inside quotes.
 */
export function isQuotedValueTextAt(text: string, offset: number): boolean {
	for (let index = 0; index < offset; index++) {
		if (text[index] === '\'' || text[index] === '"' || text[index] === '<') {
			const end = _endOfQuoted(text, index);
			const closed = end < text.length && text[end] === (text[index] === '<' ? '>' : text[index]);

			if (offset <= end || (!closed && end === text.length - 1)) {
				return true;
			}

			index = end;
		}
	}

	return false;
}

/**
 * The parts of a text between the commas and line ends outside brackets, quotes and IRIs.
 * @param text The text.
 * @returns Each part and where it starts, in order.
 */
function _segmentsOf(text: string): { start: number; text: string }[] {
	const segments: { start: number; text: string }[] = [];
	let depth = 0;
	let start = 0;

	for (let index = 0; index < text.length; index++) {
		const character = text[index];

		if (character === '\'' || character === '"' || character === '<') {
			index = _endOfQuoted(text, index);
		} else if ('([{'.includes(character)) {
			depth++;
		} else if (')]}'.includes(character)) {
			depth = Math.max(0, depth - 1);
		} else if ((character === ',' || character === '\n') && depth === 0) {
			segments.push({ start, text: text.slice(start, index) });
			start = index + 1;
		}
	}

	segments.push({ start, text: text.slice(start) });

	return segments;
}

/**
 * A value as applying reads it: its runs of white space one space, trimmed.
 * @param value The text of the value.
 * @returns The value.
 */
function _normalized(value: string): string {
	return value.replace(/\s+/g, ' ').trim();
}

/**
 * The text of values joined on one line, as it is read.
 * @param values The text of each value, in order.
 * @returns The text.
 */
export function joinValueText(values: readonly string[]): string {
	return values.join(ONE_LINE_SEPARATOR);
}

/**
 * Where each value starts in the values joined by separators.
 * @param values The text of each value.
 * @returns The offsets.
 */
function _startsOf(values: readonly string[]): number[] {
	const starts: number[] = [];
	let offset = 0;

	for (const value of values) {
		starts.push(offset);
		offset += value.length + ONE_LINE_SEPARATOR.length;
	}

	return starts;
}

/**
 * Whether the part of a text between two offsets is an expression rather than a single name: a
 * keyword, a literal or a bracket stands in it.
 * @param tokens The tokens of the text.
 * @param start Where the part starts.
 * @param end Where it ends.
 * @returns `true` for an expression.
 */
function _isExpression(tokens: readonly ManchesterTokenData[], start: number, end: number): boolean {
	return tokens.some(token => token.range.start >= start && token.range.end <= end && ['keyword', 'literal', 'punctuation'].includes(token.kind));
}

/**
 * The offset of the character that closes a quoted name, a literal or an IRI.
 * @param text The text.
 * @param at The offset of the character that opens it.
 * @returns The offset of the closing character, or of the last character where none closes it.
 */
function _endOfQuoted(text: string, at: number): number {
	const closing = text[at] === '<' ? '>' : text[at];

	for (let index = at + 1; index < text.length; index++) {
		if (text[index] === '\\' && closing !== '>') {
			index++;
		} else if (text[index] === closing || (closing === '>' && /\s/.test(text[index]))) {
			return closing === '>' && text[index] !== '>' ? index - 1 : index;
		}
	}

	return text.length - 1;
}

/**
 * The resource each name of a text stands for, by name, as the text was shown with its tokens and
 * as names were inserted into it, which the host reads a label that names several resources by. A
 * name that stands for different resources in different places stands for none.
 * @param shown The text as it was shown, and its tokens.
 * @param inserted The resource each inserted name stands for, by name.
 * @returns The IRI of the resource of each name, by name.
 */
export function getBoundNames(shown: ManchesterExpressionData, inserted: Readonly<Record<string, string>>): Record<string, string> {
	const bound = new Map<string, string | undefined>();
	const shownNames = shown.tokens.flatMap(token => token.kind === 'entity' && token.iri ? [[shown.text.slice(token.range.start, token.range.end), token.iri] as const] : []);

	for (const [name, iri] of [...shownNames, ...Object.entries(inserted)]) {
		bound.set(name, bound.has(name) && bound.get(name) !== iri ? undefined : iri);
	}

	// Without a prototype, a name such as "constructor" is looked up among the names alone.
	return Object.assign(Object.create(null) as Record<string, string>, Object.fromEntries([...bound].filter((entry): entry is [string, string] => entry[1] !== undefined)));
}
