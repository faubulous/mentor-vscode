import { describe, expect, it } from 'vitest';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ResourceOptionData, TermRelevanceData, TermSource } from '@src/services/vocabulary/term-search';
import { focusTerms, getRankingKeys, rankTermOptions, rankTerms } from './term-ranking';

/**
 * An option for a term of the example namespace.
 * @param name The local name, which is its label too.
 * @param source Where the term comes from.
 * @param relevance How relevant the term is, and its marks, if anything tells.
 * @returns The option.
 */
function option(name: string, source: TermSource, relevance?: Partial<TermRelevanceData>): ResourceOptionData {
	return { subject: RdfDataFactory.namedNode(`http://example.org/${name}`), label: name, source, ...relevance };
}

/**
 * The labels of options, in order.
 * @param options The options.
 * @returns The labels.
 */
function labelsOf(options: readonly ResourceOptionData[]): string[] {
	return options.map(entry => entry.label);
}

describe('rankTermOptions', () => {
	it('ranks predicates by relevance, wherever they come from', () => {
		const options = [
			option('zone', 'document', { relevance: 'other' }),
			option('label', 'document', { relevance: 'general' }),
			option('height', 'workspace', { relevance: 'expected' }),
			option('age', 'workspace', { relevance: 'required' }),
			option('comment', 'workspace', { relevance: 'used' })
		];
		const ranked = rankTerms(options, '', entry => getRankingKeys('predicate', { iri: entry.subject.value, label: entry.label, source: entry.source }, entry));

		expect(labelsOf(ranked)).toEqual(['age', 'height', 'comment', 'label', 'zone']);
	});

	it('ranks the terms of the document\'s own namespace right after the required ones, by relevance among themselves', () => {
		const options = [
			option('expected', 'workspace', { relevance: 'expected' }),
			option('ownOther', 'document', { relevance: 'other', ownNamespace: true }),
			option('required', 'workspace', { relevance: 'required' }),
			option('ownUsed', 'document', { relevance: 'used', ownNamespace: true })
		];

		expect(labelsOf(rankTermOptions(options, '', 'resource'))).toEqual(['required', 'ownUsed', 'ownOther', 'expected']);
	});

	it('ranks a predicate of the document\'s own namespace with those the document uses, after the more used ones and those the schema expects', () => {
		const options = [
			option('generically depends on', 'document', { relevance: 'other', ownNamespace: true }),
			option('deactivated', 'workspace', { relevance: 'general' }),
			option('definition', 'workspace', { relevance: 'used', usageCount: 36 }),
			option('description', 'workspace', { relevance: 'expected' }),
			option('depends on', 'document', { relevance: 'general', ownNamespace: true })
		];

		expect(labelsOf(rankTermOptions(options, 'de', 'predicate'))).toEqual(['description', 'definition', 'depends on', 'generically depends on']);
	});

	it('ranks the terms the document uses most first within a relevance, then by how well they match', () => {
		const options = [
			option('treeLabel', 'workspace', { relevance: 'used', usageCount: 3 }),
			option('label', 'workspace', { relevance: 'used', usageCount: 1 }),
			option('labelled', 'workspace', { relevance: 'used', usageCount: 1 })
		];

		expect(labelsOf(rankTermOptions(options, 'lab', 'predicate'))).toEqual(['treeLabel', 'label', 'labelled']);
	});

	it('ranks expected predicates by sh:order where they match as well', () => {
		const options = [option('note', 'workspace', { relevance: 'expected', order: 2 }), option('name', 'workspace', { relevance: 'expected', order: 1 }), option('notation', 'workspace', { relevance: 'expected' })];

		expect(labelsOf(rankTermOptions(options, 'n', 'predicate'))).toEqual(['name', 'note', 'notation']);
	});

	it('ranks values by their relevance, then by how well they match, then by where they come from', () => {
		const options = [option('Alice', 'document', { relevance: 'other' }), option('Elm', 'workspace', { relevance: 'expected' }), option('Oak', 'document', { relevance: 'expected' }), option('Thing', 'document')];

		expect(labelsOf(rankTermOptions(options, '', 'resource'))).toEqual(['Oak', 'Elm']);
	});

	it('offers only the relevant terms where any of them matches, and all that match where none does', () => {
		const options = [option('height', 'workspace', { relevance: 'expected' }), option('hue', 'workspace', { relevance: 'general' }), option('zone', 'workspace', { relevance: 'other' })];

		expect(labelsOf(rankTermOptions(options, 'h', 'predicate'))).toEqual(['height']);
		expect(labelsOf(rankTermOptions(options, 'hu', 'predicate'))).toEqual(['hue']);
		expect(labelsOf(rankTermOptions(options, 'e', 'predicate'))).toEqual(['height']);
		expect(labelsOf(rankTermOptions(options, 'z', 'predicate'))).toEqual(['zone']);
	});
});

describe('focusTerms', () => {
	it('keeps the required, expected and used terms where there are any, else all terms', () => {
		const relevanceOf = (term: string) => ({ relevance: ({ a: 'required', b: 'expected', c: 'used', d: 'general', e: 'other' } as const)[term as 'a'] });

		expect(focusTerms(['a', 'b', 'c', 'd', 'e'], relevanceOf)).toEqual(['a', 'b', 'c']);
		expect(focusTerms(['d', 'e'], relevanceOf)).toEqual(['d', 'e']);
		expect(focusTerms(['x'], () => undefined)).toEqual(['x']);
	});

	it('keeps the terms of the document\'s own namespace too, which alone narrow nothing', () => {
		const relevanceOf = (term: string) => ({ a: { relevance: 'expected' }, b: { relevance: 'other', ownNamespace: true }, c: { relevance: 'general' }, d: { ownNamespace: true } } as const)[term as 'a'];

		expect(focusTerms(['a', 'b', 'c'], relevanceOf)).toEqual(['a', 'b']);
		expect(focusTerms(['c', 'd'], relevanceOf)).toEqual(['c', 'd']);
	});
});
