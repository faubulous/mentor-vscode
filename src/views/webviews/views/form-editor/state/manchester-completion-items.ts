import type { ManchesterCompletion, ManchesterEntityKind } from '@faubulous/mentor-rdf-parsers';
import { ResourceOptionData, TermSearchTargetType } from '../form-editor-model';
import { TermMarks } from '@src/utilities/term-marks';
import { getValueTextValueAt } from './value-text';

/**
 * How many keywords and terms the completion of a Manchester text offers at most.
 */
const MAX_ITEMS = 50;

/**
 * The type of terms searched for each kind of entity a Manchester text expects, the first that is
 * expected being searched.
 */
const TARGET_TYPES: readonly [ManchesterEntityKind, TermSearchTargetType][] = [
	['class', 'class'],
	['datatype', 'datatype'],
	['objectProperty', 'predicate'],
	['dataProperty', 'predicate'],
	['individual', 'resource']
];

/**
 * A keyword or a name the completion of a Manchester text offers.
 */
export interface ManchesterCompletionItem {
	/**
	 * The text the item is shown by.
	 */
	label: string;

	/**
	 * The text picking the item writes in place of what is typed.
	 */
	insert: string;

	/**
	 * The name of the term of the item that names no other term, written in place of the text it
	 * inserts where that stands for another term in the text already.
	 */
	uniqueInsert?: string;

	/**
	 * The IRI of the term of the item; none for a keyword.
	 */
	iri?: string;

	/**
	 * What is shown after the label, muted, such as the IRI of a term.
	 */
	detail?: string;

	/**
	 * The glyph shown before the label, such as that of the kind of a term.
	 */
	iconName?: string;

	/**
	 * The marks shown at the end of the item, which tell why a term is offered where it stands.
	 */
	marks?: readonly string[];

	/**
	 * Whether the item is a keyword.
	 */
	keyword: boolean;
}

/**
 * What may be written at the caret of a text of names only, which needs no reading: each value
 * between the commas is one name, which a picked name replaces, or a name goes at the caret where
 * it stands in no value.
 * @param text The text.
 * @param caret Where the caret stands.
 * @param namesOf The type of terms the text names.
 * @returns The completion, which expects names of that type and offers no keywords.
 */
export function getNameCompletion(text: string, caret: number, namesOf: TermSearchTargetType): ManchesterCompletion {
	const value = getValueTextValueAt(text, caret);
	const range = value && caret >= value.start ? { start: value.start, end: value.end } : { start: caret, end: caret };
	const kind = TARGET_TYPES.find(([, type]) => type === namesOf)?.[0] ?? 'class';

	return { range, expects: [kind], keywords: [] };
}

/**
 * The type of terms the completion searches for where a Manchester text expects names.
 * @param completion What may be written at the caret.
 * @returns The type, or `undefined` where no name fits.
 */
export function getCompletionTargetType(completion: ManchesterCompletion | undefined): TermSearchTargetType | undefined {
	return TARGET_TYPES.find(([kind]) => completion?.expects.includes(kind))?.[1];
}

/**
 * The text the terms are searched for: the name typed at the caret, without the quote or the
 * angle bracket it starts with.
 * @param typed The text typed at the caret.
 * @returns The text to search.
 */
export function getCompletionSearchText(typed: string): string {
	return typed.replace(/^['<]/, '').replace(/['>]$/, '');
}

/**
 * The items the completion of a Manchester text offers: the keywords that start with what is typed,
 * then the terms found for it, each by its name in the Manchester syntax and each term once. What
 * is typed in full already is not offered, unless the name stands for several terms, such as the
 * label `Class` for `rdfs:Class` and `owl:Class`, so one of them can be picked.
 * @param completion What may be written at the caret.
 * @param typed The text typed at the caret, which a picked item replaces.
 * @param terms The terms found for it, best first.
 * @returns The items, in order.
 */
export function getCompletionItems(completion: ManchesterCompletion, typed: string, terms: readonly ResourceOptionData[]): ManchesterCompletionItem[] {
	const lowerTyped = typed.toLowerCase();
	const keywords = completion.keywords
		.filter(keyword => keyword.toLowerCase().startsWith(lowerTyped))
		.map((keyword): ManchesterCompletionItem => ({ label: keyword, insert: keyword, keyword: true }));
	const names = completion.expects.length > 0 ? _getNameItems(terms) : [];
	const typedNames = names.filter(item => item.insert === typed).length;

	return [...keywords, ...names]
		.filter(item => item.insert !== typed || (!item.keyword && typedNames > 1))
		.slice(0, MAX_ITEMS);
}

/**
 * The items of the terms found, each term once, by its name in the Manchester syntax.
 * @param terms The terms found, best first.
 * @returns The items, in order.
 */
function _getNameItems(terms: readonly ResourceOptionData[]): ManchesterCompletionItem[] {
	const seen = new Set<string>();
	const items: ManchesterCompletionItem[] = [];

	for (const term of terms) {
		if (seen.has(term.subject.value)) {
			continue;
		}

		seen.add(term.subject.value);
		items.push({
			label: term.label,
			insert: term.manchesterName ?? `<${term.subject.value}>`,
			uniqueInsert: term.manchesterUniqueName ?? `<${term.subject.value}>`,
			iri: term.subject.value,
			detail: term.subject.value,
			iconName: term.iconName,
			marks: TermMarks.getMarks(term),
			keyword: false
		});
	}

	return items;
}
