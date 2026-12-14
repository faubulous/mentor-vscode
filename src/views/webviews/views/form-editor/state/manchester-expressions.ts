import type { ManchesterProblem, ManchesterSyntaxToken } from '@faubulous/mentor-rdf-parsers';
import { ManchesterTokenData } from '../form-editor-model';

/**
 * A part of a Manchester text that is highlighted alike: the part of one token, or text between
 * tokens, and whether a problem is at it.
 */
export interface ManchesterSegment {
	/**
	 * The text of the part.
	 */
	text: string;

	/**
	 * The offset of the part in the text.
	 */
	start: number;

	/**
	 * What the token the part belongs to is, where it belongs to one.
	 */
	kind?: ManchesterSyntaxToken['kind'];

	/**
	 * The IRI the name the part belongs to stands for, where it stands for one.
	 */
	iri?: string;

	/**
	 * The description of the problem at the part, where there is one.
	 */
	problem?: string;
}

/**
 * A part of a Manchester text as its field shows it: a name of a resource as a pill, or text
 * highlighted by its tokens.
 */
export type ManchesterPiece =
	/**
	 * A name, shown as the pill of the resource it stands for.
	 */
	| { kind: 'pill'; start: number; end: number; token: ManchesterTokenData; problem?: string }
	/**
	 * Text, highlighted alike.
	 */
	| { kind: 'text'; segment: ManchesterSegment };

/**
 * The tokens of a text, carried over to the text it was edited into: those before the edit stay
 * where they are, those after it move with the text, and those the edit touched are left out.
 * Shows the tokens of an edited text while the host has not read it yet.
 * @param before The text the tokens are of.
 * @param after The edited text.
 * @param tokens The tokens of the text before the edit.
 * @returns The tokens that still stand in the edited text.
 */
export function shiftTokens<T extends Pick<ManchesterSyntaxToken, 'range'>>(before: string, after: string, tokens: readonly T[]): T[] {
	if (before === after) {
		return [...tokens];
	}

	const shorter = Math.min(before.length, after.length);
	let prefix = 0;

	while (prefix < shorter && before[prefix] === after[prefix]) {
		prefix++;
	}

	let suffix = 0;

	while (suffix < shorter - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) {
		suffix++;
	}

	const delta = after.length - before.length;
	const suffixStart = before.length - suffix;

	return tokens.flatMap(token => {
		if (token.range.end <= prefix) {
			return [token];
		}

		if (token.range.start >= suffixStart) {
			return [{ ...token, range: { start: token.range.start + delta, end: token.range.end + delta } }];
		}

		return [];
	});
}

/**
 * The parts of a Manchester text as they are highlighted: split wherever a token or a problem
 * starts or ends. A problem at no text, such as an expression missing at the end, marks the
 * character before it.
 * @param text The text.
 * @param tokens The tokens of the text.
 * @param problems The problems of the text.
 * @returns The parts, in order, which together are the text.
 */
export function getManchesterSegments(text: string, tokens: readonly ManchesterSyntaxToken[], problems: readonly ManchesterProblem[] = []): ManchesterSegment[] {
	const marked = problems.map(problem => ({ message: problem.message, range: _widenedRange(problem.range, text.length) }));
	const offsets = new Set<number>([0, text.length]);

	for (const range of [...tokens.map(token => token.range), ...marked.map(problem => problem.range)]) {
		offsets.add(Math.max(0, Math.min(range.start, text.length)));
		offsets.add(Math.max(0, Math.min(range.end, text.length)));
	}

	const sorted = [...offsets].sort((first, second) => first - second);
	const segments: ManchesterSegment[] = [];

	for (let index = 0; index < sorted.length - 1; index++) {
		const start = sorted[index];
		const end = sorted[index + 1];
		const token = tokens.find(candidate => candidate.range.start <= start && end <= candidate.range.end);
		const problem = marked.find(candidate => candidate.range.start <= start && end <= candidate.range.end);

		segments.push({ text: text.slice(start, end), start, kind: token?.kind, iri: token?.iri, problem: problem?.message });
	}

	return segments;
}

/**
 * The parts of a Manchester text as its field shows them: each name that stands for a resource as
 * its pill, but the name being typed, which stays text until the caret leaves it, and the rest as
 * text highlighted by its tokens.
 * @param text The text.
 * @param tokens The tokens of the text.
 * @param problems The problems of the text.
 * @param typing The offset of the name being typed, which is shown as text.
 * @returns The parts, in order, which together are the text.
 */
export function getManchesterPieces(text: string, tokens: readonly ManchesterTokenData[], problems: readonly ManchesterProblem[] = [], typing?: number): ManchesterPiece[] {
	const pills = tokens.filter(token => token.kind === 'entity' && token.iri && token.range.end <= text.length && !_touches(token, typing));
	const pieces: ManchesterPiece[] = [];

	for (const segment of getManchesterSegments(text, tokens, problems)) {
		const token = pills.find(pill => pill.range.start <= segment.start && segment.start < pill.range.end);
		const last = pieces[pieces.length - 1];

		if (!token) {
			pieces.push({ kind: 'text', segment });
		} else if (last?.kind === 'pill' && last.token === token) {
			last.problem = last.problem ?? segment.problem;
		} else {
			pieces.push({ kind: 'pill', start: token.range.start, end: token.range.end, token, problem: segment.problem });
		}
	}

	return pieces;
}

/**
 * The label a pill shows for a name: the label of its resource, else the name without its quotes.
 * @param token The token of the name.
 * @param name The name as the text writes it.
 * @returns The label.
 */
export function getPillLabel(token: ManchesterTokenData, name: string): string {
	if (token.label) {
		return token.label;
	}

	return name.startsWith("'") ? name.slice(1, name.endsWith("'") && name.length > 1 ? -1 : undefined).replace(/\\(.)/g, '$1') : name;
}

/**
 * Whether a token holds an offset or ends or starts at it.
 * @param token The token.
 * @param offset The offset, if any.
 * @returns `true` where it touches the offset.
 */
function _touches(token: ManchesterSyntaxToken, offset: number | undefined): boolean {
	return offset !== undefined && token.range.start <= offset && offset <= token.range.end;
}

/**
 * The range of a problem as it is marked: a range of no text covers the character before it, or
 * the first character where it stands at the start.
 * @param range The range of the problem.
 * @param length The length of the text.
 * @returns The range marked.
 */
function _widenedRange(range: { start: number; end: number }, length: number): { start: number; end: number } {
	if (range.end > range.start) {
		return range;
	}

	return range.start > 0 ? { start: range.start - 1, end: range.start } : { start: 0, end: Math.min(1, length) };
}
