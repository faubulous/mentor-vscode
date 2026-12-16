import { getLocalPartAndQuery } from '@src/utilities/uri';
import { ResourceOptionData, TermRelevance, TermRelevanceData, TermSearchTargetType, TermSource } from '@src/services/vocabulary/term-search';

/**
 * What a term is matched and ranked by.
 */
export interface TermRankingKeys {
	/**
	 * The IRI of the term, whose local part is matched.
	 */
	iri: string;

	/**
	 * The label of the term.
	 */
	label: string;

	/**
	 * The prefixed name of the term, if it has one.
	 */
	prefixedName?: string;

	/**
	 * Where the term comes from; absent where the source does not rank it, as for predicates, which
	 * their relevance ranks instead.
	 */
	source?: TermSource;

	/**
	 * How relevant the term is to the statement it is picked for; absent where nothing tells.
	 */
	relevance?: TermRelevance;

	/**
	 * How often the document uses the term in the same place.
	 */
	usageCount?: number;

	/**
	 * The position of a predicate among the others of its form, from `sh:order`.
	 */
	order?: number;

	/**
	 * Whether the term is in the namespace of the document's own terms.
	 */
	ownNamespace?: boolean;
}

/**
 * A term that matches typed text, with what ranks it.
 */
interface TermMatch<T> {
	/**
	 * The term.
	 */
	term: T;

	/**
	 * What it is ranked by.
	 */
	keys: TermRankingKeys;

	/**
	 * How well it matches: `0` where a name starts with the text, `1` where a word of the label
	 * does, `2` where a name contains it.
	 */
	quality: number;
}

/**
 * The rank of each relevance: the required and expected terms first, then those the document uses
 * in the same place, then those nothing tells about, then those expected elsewhere.
 */
const RELEVANCE_RANK: Record<TermRelevance, number> = { required: 0, expected: 1, used: 2, general: 3, other: 4 };

/**
 * The relevances a picker narrows its list to where any term of them matches.
 */
const FOCUSED_RELEVANCES: ReadonlySet<TermRelevance> = new Set(['required', 'expected', 'used']);

/**
 * The rank of each source: the document first, then the vocabularies it declares, then the rest.
 */
const SOURCE_RANK: Record<TermSource, number> = { document: 0, declared: 1, workspace: 2 };

/**
 * Compares labels and IRIs, made once, as it is far faster than comparing strings one by one.
 */
const COLLATOR = new Intl.Collator();

/**
 * The terms that match typed text, ranked: the required ones first, then those in the namespace
 * of the document's own terms, then the others; within each, by how relevant they are to the
 * statement they are picked for, then by how often the document uses them there, then by how well they match, then by
 * `sh:order`, then by source where it ranks them, then by label and IRI. The host ranks the terms
 * of a search by it, and a picker the terms of its last answer while the next is on its way, so
 * both agree on the terms shown and their order.
 * @param terms The terms.
 * @param text The typed text; empty matches every term.
 * @param keysOf What a term is matched and ranked by.
 * @returns The matching terms, best first.
 */
export function rankTerms<T>(terms: Iterable<T>, text: string, keysOf: (term: T) => TermRankingKeys): T[] {
	const needle = text.trim().toLowerCase();
	const matches: TermMatch<T>[] = [];

	for (const term of terms) {
		const keys = keysOf(term);
		const quality = _matchQuality(needle, keys);

		if (quality >= 0) {
			matches.push({ term, keys, quality });
		}
	}

	return matches.sort(_compareMatches).map(match => match.term);
}

/**
 * Narrow ranked terms where any of them is required, expected or used: to those, and to the terms
 * in the namespace of the document's own terms, which are never narrowed away; else keep all, so
 * typed text that matches no relevant term still finds the rest.
 * @param ranked The terms, ranked by {@link rankTerms}, which puts the relevant ones first.
 * @param relevanceOf How relevant a term is; `undefined` where nothing tells.
 * @returns The relevant terms with the document's own, or all terms where none is relevant.
 */
export function focusTerms<T>(ranked: readonly T[], relevanceOf: (term: T) => Partial<TermRelevanceData> | undefined): T[] {
	if (!ranked.some(term => _isRelevant(relevanceOf(term)?.relevance))) {
		return [...ranked];
	}

	return ranked.filter(term => isFocusedTerm(relevanceOf(term)));
}

/**
 * Indicate whether a term is one a picker narrows its list to.
 * @param relevance How relevant the term is; `undefined` where nothing tells.
 * @returns `true` for required, expected and used terms, and those in the namespace of the
 * document's own terms.
 */
export function isFocusedTerm(relevance: Partial<TermRelevanceData> | undefined): boolean {
	return relevance?.ownNamespace === true || _isRelevant(relevance?.relevance);
}

/**
 * Indicate whether a relevance narrows the list of a picker: required, expected or used.
 * @param relevance The relevance; `undefined` where nothing tells.
 * @returns `true` where it does.
 */
function _isRelevant(relevance: TermRelevance | undefined): boolean {
	return relevance !== undefined && FOCUSED_RELEVANCES.has(relevance);
}

/**
 * The options of a search that match typed text, ranked as {@link rankTerms} ranks terms and
 * narrowed as {@link focusTerms} narrows them, as a picker narrows its last answer by.
 * @param options The options.
 * @param text The typed text; empty matches every option.
 * @param targetType The type of terms searched.
 * @returns The matching options, best first.
 */
export function rankTermOptions(options: Iterable<ResourceOptionData>, text: string, targetType: TermSearchTargetType): ResourceOptionData[] {
	const ranked = rankTerms(options, text, option => getRankingKeys(targetType, { iri: option.subject.value, label: option.label, prefixedName: option.prefixedName, source: option.source }, option));

	return focusTerms(ranked, option => option);
}

/**
 * What a term of a search is ranked by: predicates by their relevance and usage, then by how well
 * they match, their order and alphabetically, as their schema tells what is relevant; a predicate
 * of the namespace of the document's own terms ranks as one the document uses, as the predicates
 * of a resource come from other vocabularies as often, while the values of predicates are mostly
 * the document's own. Other terms rank the same, with their source after how well they match, and
 * those of the document's own namespace first after the required ones.
 * @param targetType The type of terms searched.
 * @param term The IRI, label, prefixed name and source of the term.
 * @param relevance How relevant the term is to the statement it is picked for, if anything tells.
 * @returns The keys.
 */
export function getRankingKeys(targetType: TermSearchTargetType, term: { iri: string; label: string; prefixedName?: string; source: TermSource }, relevance: Partial<TermRelevanceData> | undefined): TermRankingKeys {
	const predicate = targetType === 'predicate';

	return {
		iri: term.iri,
		label: term.label,
		prefixedName: term.prefixedName,
		source: predicate ? undefined : term.source,
		relevance: predicate && relevance?.ownNamespace ? _atLeastUsed(relevance.relevance) : relevance?.relevance,
		usageCount: relevance?.usageCount,
		order: relevance?.order,
		ownNamespace: predicate ? undefined : relevance?.ownNamespace
	};
}

/**
 * Raise a relevance to that of the terms the document uses, where it is lower.
 * @param relevance The relevance; `undefined` where nothing tells.
 * @returns The relevance.
 */
function _atLeastUsed(relevance: TermRelevance | undefined): TermRelevance {
	return relevance !== undefined && RELEVANCE_RANK[relevance] < RELEVANCE_RANK.used ? relevance : 'used';
}

/**
 * The items that match typed text, as a picker matches what it offers besides terms: those whose
 * name starts with the text first, then those with a word of the label that does, then those with
 * a name that contains it, each in the order given.
 * @param items The items, in the order they are offered in.
 * @param text The typed text; empty matches every item.
 * @param namesOf The names an item is matched by, its label first.
 * @returns The matching items, best first.
 */
export function narrowByMatch<T>(items: Iterable<T>, text: string, namesOf: (item: T) => readonly (string | undefined)[]): T[] {
	const needle = text.trim().toLowerCase();
	const matches: { item: T; quality: number }[] = [];

	for (const item of items) {
		const quality = _qualityOfNames(needle, namesOf(item));

		if (quality >= 0) {
			matches.push({ item, quality });
		}
	}

	return matches.sort((a, b) => a.quality - b.quality).map(match => match.item);
}

/**
 * How well a term matches typed text, by its label, the local part of its IRI and its prefixed
 * name.
 * @param needle The typed text, trimmed and in lower case; empty matches every term.
 * @param keys What the term is matched by.
 * @returns The quality, as {@link _qualityOfNames} tells it.
 */
function _matchQuality(needle: string, keys: TermRankingKeys): number {
	return _qualityOfNames(needle, [keys.label, getLocalPartAndQuery(keys.iri), keys.prefixedName]);
}

/**
 * How well names match typed text.
 * @param needle The typed text, trimmed and in lower case; empty matches any names.
 * @param names The names, the label first, whose words are matched too.
 * @returns `0` where a name starts with the text, `1` where a word of the label does, `2` where a
 * name contains it, `-1` where none matches.
 */
function _qualityOfNames(needle: string, names: readonly (string | undefined)[]): number {
	if (needle === '') {
		return 0;
	}

	const lowered = names.map(name => (name ?? '').toLowerCase());

	if (lowered.some(name => name.startsWith(needle))) {
		return 0;
	}

	if ((lowered[0] ?? '').split(/[\s_\-/]+/).some(word => word.startsWith(needle))) {
		return 1;
	}

	return lowered.some(name => name.includes(needle)) ? 2 : -1;
}

/**
 * Order matches: the required ones, then those in the namespace of the document's own terms, then
 * the others; within each by relevance, then by usage, most used first, then by how well they
 * match, then by order, then by source, then by label and IRI.
 * @param a A match.
 * @param b Another match.
 * @returns A negative number when `a` comes first, a positive one when `b` does.
 */
function _compareMatches<T>(a: TermMatch<T>, b: TermMatch<T>): number {
	return _groupRankOf(a.keys) - _groupRankOf(b.keys)
		|| RELEVANCE_RANK[a.keys.relevance ?? 'general'] - RELEVANCE_RANK[b.keys.relevance ?? 'general']
		|| (b.keys.usageCount ?? 0) - (a.keys.usageCount ?? 0)
		|| a.quality - b.quality
		|| (a.keys.order ?? Infinity) - (b.keys.order ?? Infinity)
		|| _sourceRankOf(a.keys) - _sourceRankOf(b.keys)
		|| COLLATOR.compare(a.keys.label, b.keys.label)
		|| COLLATOR.compare(a.keys.iri, b.keys.iri);
}

/**
 * The rank of the group of a term: the required terms first, then those in the namespace of the
 * document's own terms, then the others.
 * @param keys What the term is ranked by.
 * @returns The rank.
 */
function _groupRankOf(keys: TermRankingKeys): number {
	if (keys.relevance === 'required') {
		return 0;
	}

	return keys.ownNamespace ? 1 : 2;
}

/**
 * The rank of the source of a term, the same for every term where the source does not rank it.
 * @param keys What the term is ranked by.
 * @returns The rank.
 */
function _sourceRankOf(keys: TermRankingKeys): number {
	return keys.source ? SOURCE_RANK[keys.source] : 0;
}
