import 'reflect-metadata';
import * as rdfjs from '@rdfjs/types';
import { DataFactory } from 'rdf-data-factory';
import { EncodedQuadTerms, RdfStore, RdfStoreIndexNestedMap, TermDictionaryNumberRecordFullTerms } from 'rdf-stores';
import { IndexLayoutLookups, LookupCase } from './index-layout-lookups';
import { INDEX_LAYOUT_VARIANTS, IndexLayoutVariant, QuadComponent } from './index-layout-variant';
import { IndexLayoutWorkspace } from './index-layout-workspace';
import { InlineLeafNestedMapIndex } from './inline-leaf-nested-map-index';

const factory = new DataFactory();

/**
 * Verifies that an index layout returns exactly what Mentor's layout today (A)
 * returns: first add/remove round trips on small stores, including a
 * statement in two graphs, then reads and counts of all 16 patterns on the
 * loaded corpus, with sampled hits and misses. Throws on the first mismatch;
 * prints a Markdown summary to stdout.
 *
 * Settings: `PERF_VARIANTS` (the layouts to check against A; G-inline by
 * default), `PERF_WORKSPACE_FILES` (200), `PERF_VERIFY_CASES` (200).
 */
export class IndexLayoutsVerification {
	private readonly _caseCount = Number.parseInt(process.env.PERF_VERIFY_CASES ?? '200', 10);

	private readonly _fileCount = Number.parseInt(process.env.PERF_WORKSPACE_FILES ?? '200', 10);

	private _comparisonCount = 0;

	/**
	 * Runs the round trips and the corpus comparison for each selected layout.
	 */
	async run(): Promise<void> {
		const reference = INDEX_LAYOUT_VARIANTS.find(variant => variant.name === 'A')!;
		const names = (process.env.PERF_VARIANTS ?? 'G-inline').split(',');
		const variants = names.map(name => INDEX_LAYOUT_VARIANTS.find(variant => variant.name === name)!);

		for (const variant of variants) {
			this._checkRoundTrips(reference, variant);
		}

		process.stdout.write(`Round trips: ${this._comparisonCount} comparisons, all equal.\n\n`);

		const corpus = IndexLayoutWorkspace.generateCorpus(this._fileCount);
		const expected = new IndexLayoutWorkspace(reference);

		await expected.load(corpus);

		for (const variant of variants) {
			await this._checkCorpus(expected, variant, corpus);
		}

		this._checkTermEnumeration([...expected.store.matchQuads(null, null, null, null)].slice(0, 50000));
	}

	/**
	 * Compares the term enumeration of the inline-leaf index (`findTerms`,
	 * `countTerms`) with rdf-stores' nested-Map index holding the same quads in
	 * SPOG order, for every choice of matched components and sampled filters.
	 */
	private _checkTermEnumeration(quads: rdfjs.Quad[]): void {
		const dictionary = new TermDictionaryNumberRecordFullTerms();
		const options = { dictionary } as unknown as ConstructorParameters<typeof InlineLeafNestedMapIndex>[0];
		const expected = new RdfStoreIndexNestedMap<number, boolean>(options as never);
		const actual = new InlineLeafNestedMapIndex(options);
		const encoded = quads.map(quad => [quad.subject, quad.predicate, quad.object, quad.graph].map(term => dictionary.encode(term)) as EncodedQuadTerms<number>);
		let compared = 0;

		encoded.forEach(key => this._assert(expected.set(key, true) === actual.set(key), 'term enumeration: set'));

		for (let mask = 1; mask < 16; mask++) {
			const matchTerms = [0, 1, 2, 3].map(bit => (mask & (1 << bit)) !== 0);

			for (const filterTerms of this._sampleFilters(encoded)) {
				const sort = (rows: number[][]) => rows.map(row => row.join()).sort();
				const expectedRows = sort([...expected.findTerms(matchTerms, filterTerms)]);
				const actualRows = sort([...actual.findTerms(matchTerms, filterTerms)]);

				this._assert(expectedRows.join('|') === actualRows.join('|'), `findTerms ${matchTerms} ${filterTerms}: ${actualRows.length} rows, nested Map ${expectedRows.length}`);
				this._assert(expected.countTerms(matchTerms, filterTerms) === actual.countTerms(matchTerms, filterTerms), `countTerms ${matchTerms} ${filterTerms}`);
				compared++;
			}
		}

		process.stdout.write(`Term enumeration of the inline-leaf index over ${quads.length.toLocaleString('en-US')} quads: ${compared} findTerms/countTerms cases equal to rdf-stores' nested-Map index.\n`);
	}

	/**
	 * Returns filters for the term enumeration: none, and filters of each mask built from sampled quads.
	 */
	private _sampleFilters(encoded: EncodedQuadTerms<number>[]): (EncodedQuadTerms<number | undefined> | undefined)[] {
		const filters: (EncodedQuadTerms<number | undefined> | undefined)[] = [undefined];

		for (let mask = 1; mask < 16; mask++) {
			for (const index of [7, 4099, 31337]) {
				const key = encoded[index % encoded.length];

				filters.push(key.map((id, bit) => (mask & (1 << bit)) !== 0 ? id : undefined) as EncodedQuadTerms<number | undefined>);
			}
		}

		return filters;
	}

	/**
	 * Adds and removes statements in a store of the layout and one of A, comparing every pattern after each step.
	 */
	private _checkRoundTrips(reference: IndexLayoutVariant, variant: IndexLayoutVariant): void {
		const [g1, g2] = [factory.namedNode('urn:g1'), factory.namedNode('urn:g2')];
		const [s, p, o, o2] = ['urn:s', 'urn:p', 'urn:o', 'urn:o2'].map(iri => factory.namedNode(iri));
		const first = factory.quad(s, p, o, g1);
		const sameInSecondGraph = factory.quad(s, p, o, g2);
		const other = factory.quad(s, p, o2, g1);
		const expected = reference.createRdfStore();
		const actual = variant.createRdfStore();
		const steps: [string, (store: RdfStore<number, rdfjs.Quad>) => boolean][] = [
			['add first', store => store.addQuad(first)],
			['add first again', store => store.addQuad(first)],
			['add the same statement in a second graph', store => store.addQuad(sameInSecondGraph)],
			['add another statement', store => store.addQuad(other)],
			['remove an absent statement', store => store.removeQuad(factory.quad(s, p, o, factory.namedNode('urn:g3')))],
			['remove first from the first graph', store => store.removeQuad(first)],
			['add first again', store => store.addQuad(first)],
			['remove the statement from the second graph', store => store.removeQuad(sameInSecondGraph)],
			['remove first', store => store.removeQuad(first)],
			['remove the other statement', store => store.removeQuad(other)]
		];

		for (const [name, step] of steps) {
			const expectedResult = step(expected);
			const actualResult = step(actual);

			this._assert(expectedResult === actualResult && expected.size === actual.size, `${variant.name}, ${name}: returned ${actualResult} (size ${actual.size}), A ${expectedResult} (size ${expected.size})`);
			this._compareAllPatterns(expected, actual, [first, sameInSecondGraph, other], `${variant.name}, after ${name}`);
		}

		this._checkLeafShapes(variant, first, sameInSecondGraph);
	}

	/**
	 * Checks that an inline-leaf index keeps one graph inline, a set for two, and inline again after removing one.
	 */
	private _checkLeafShapes(variant: IndexLayoutVariant, first: rdfjs.Quad, second: rdfjs.Quad): void {
		const store = variant.createRdfStore();
		const wrapped = (store as unknown as { indexesWrapped: { index: unknown; componentOrder: QuadComponent[] }[] }).indexesWrapped;
		const inline = wrapped.find(entry => entry.index instanceof InlineLeafNestedMapIndex && entry.componentOrder.join() === 'subject,predicate,object,graph');

		if (!inline) {
			return;
		}

		const index = inline.index as InlineLeafNestedMapIndex;
		const leafOf = () => index.getLeaf([first.subject, first.predicate, first.object].map(term => store.dictionary.encode(term)) as [number, number, number]);

		store.addQuad(first);
		this._assert(typeof leafOf() === 'number', `${variant.name}: one graph is not inline`);
		store.addQuad(second);
		this._assert(leafOf() instanceof Set && (leafOf() as Set<number>).size === 2, `${variant.name}: two graphs are not a set`);
		store.removeQuad(first);
		this._assert(leafOf() === store.dictionary.encode(second.graph), `${variant.name}: one graph left is not inline again`);
		store.removeQuad(second);
		this._assert(leafOf() === undefined && index.countSetLeaves() === 0, `${variant.name}: the emptied path is not removed`);
		this._comparisonCount += 4;
	}

	/**
	 * Compares reads and counts of every pattern built from the given statements.
	 */
	private _compareAllPatterns(expected: RdfStore<number, rdfjs.Quad>, actual: RdfStore<number, rdfjs.Quad>, quads: rdfjs.Quad[], context: string): void {
		for (const bound of IndexLayoutVariant.getAllPatterns()) {
			for (const quad of quads) {
				const item = this._case(quad, quad, bound);

				this._compare(
					[...expected.readQuads(item.subject, item.predicate, item.object, item.graph)],
					[...actual.readQuads(item.subject, item.predicate, item.object, item.graph)],
					expected.countQuads(item.subject, item.predicate, item.object, item.graph),
					actual.countQuads(item.subject, item.predicate, item.object, item.graph),
					`${context}, ${IndexLayoutVariant.toPatternName(bound)}`
				);
			}
		}
	}

	/**
	 * Loads the corpus into the layout and compares every quad and every pattern with A.
	 */
	private async _checkCorpus(expected: IndexLayoutWorkspace, variant: IndexLayoutVariant, corpus: Map<string, string>): Promise<void> {
		const actual = new IndexLayoutWorkspace(variant);

		await actual.load(corpus);

		const allExpected = [...expected.store.matchQuads(null, null, null, null)];
		const allActual = [...actual.store.matchQuads(null, null, null, null)];

		this._compare(allExpected, allActual, expected.store.size, actual.store.size, `${variant.name}, all quads`);

		const quads = [...expected.fileGraphs.keys()].flatMap(uri => expected.getFileQuads(uri));
		const lookups = new IndexLayoutLookups(quads, this._caseCount, 11);
		const hits = lookups.createMaskPatterns([...expected.fileGraphs.values()], 'direct', 1);
		const misses = this._createMissCases(lookups.createMaskPatterns([...expected.fileGraphs.values()], 'direct', 1));
		let compared = 0;

		for (const pattern of [...hits, ...misses]) {
			for (const item of pattern.cases) {
				this._compareCase(expected, actual, item, `${variant.name}, ${pattern.name}`);
				compared++;
			}
		}

		process.stdout.write(`${variant.name} (${variant.description}): ${allActual.length.toLocaleString('en-US')} quads equal to A; ${compared.toLocaleString('en-US')} pattern cases (${hits.length} patterns with hits, ${misses.length} with mixed terms) equal in reads and countQuads; ${this._countSetLeaves(actual)}.\n`);
	}

	/**
	 * Builds cases that mix the terms of two statements, which mostly find nothing.
	 */
	private _createMissCases(patterns: ReturnType<IndexLayoutLookups['createMaskPatterns']>) {
		return patterns.filter(pattern => pattern.bound.length >= 2).map(pattern => ({
			...pattern,
			name: `${pattern.name} mixed`,
			cases: pattern.cases.map((item, index) => {
				const other = pattern.cases[(index + 1) % pattern.cases.length];

				return { ...item, subject: item.subject ? item.subject : null, object: other.object ?? item.object, graph: other.graph ?? item.graph };
			})
		}));
	}

	/**
	 * Compares one case through Mentor's store.
	 */
	private _compareCase(expected: IndexLayoutWorkspace, actual: IndexLayoutWorkspace, item: LookupCase, context: string): void {
		this._compare(
			[...expected.store.matchQuads(item.subject, item.predicate, item.object, item.graph)],
			[...actual.store.matchQuads(item.subject, item.predicate, item.object, item.graph)],
			expected.store.countQuads(item.subject, item.predicate, item.object, item.graph),
			actual.store.countQuads(item.subject, item.predicate, item.object, item.graph),
			context
		);
	}

	/**
	 * Compares two result lists as sets of quads, and two counts.
	 */
	private _compare(expected: rdfjs.Quad[], actual: rdfjs.Quad[], expectedCount: number, actualCount: number, context: string): void {
		const expectedKeys = expected.map(quad => this._key(quad)).sort();
		const actualKeys = actual.map(quad => this._key(quad)).sort();
		const equal = expectedKeys.length === actualKeys.length && expectedKeys.every((key, index) => key === actualKeys[index]);

		this._assert(equal, `${context}: ${actualKeys.length} quads, A ${expectedKeys.length}`);
		this._assert(expectedCount === actualCount && actualCount === actualKeys.length, `${context}: countQuads ${actualCount}, A ${expectedCount}, read ${actualKeys.length}`);
		this._comparisonCount++;
	}

	/**
	 * Reports the set leaves of the layout's inline-leaf indexes.
	 */
	private _countSetLeaves(workspace: IndexLayoutWorkspace): string {
		const wrapped = (workspace.store as unknown as { _store: { indexesWrapped: { index: unknown; componentOrder: QuadComponent[] }[] } })._store.indexesWrapped;
		const counts = wrapped
			.filter(entry => entry.index instanceof InlineLeafNestedMapIndex)
			.map(entry => `${IndexLayoutVariant.toLetters(entry.componentOrder)} ${(entry.index as InlineLeafNestedMapIndex).countSetLeaves()}`);

		return counts.length > 0 ? `set leaves (statements in two or more graphs): ${counts.join(', ')}` : 'no inline-leaf index';
	}

	/**
	 * Creates a case from two statements: bound components from the first, object and graph from the second.
	 */
	private _case(quad: rdfjs.Quad, other: rdfjs.Quad, bound: QuadComponent[]): LookupCase {
		return {
			subject: bound.includes('subject') ? quad.subject : null,
			predicate: bound.includes('predicate') ? quad.predicate : null,
			object: bound.includes('object') ? other.object : null,
			graph: bound.includes('graph') ? other.graph : null
		};
	}

	/**
	 * Returns a key that identifies a quad by its terms.
	 */
	private _key(quad: rdfjs.Quad): string {
		return [quad.subject, quad.predicate, quad.object, quad.graph].map(term => term.termType === 'Literal'
			? `L${JSON.stringify([term.value, term.language, term.datatype.value])}`
			: `${term.termType[0]}${term.value}`).join(' ');
	}

	/**
	 * Throws when a condition does not hold.
	 */
	private _assert(condition: boolean, message: string): void {
		if (!condition) {
			throw new Error(`Mismatch: ${message}`);
		}
	}
}

new IndexLayoutsVerification().run().catch(error => {
	process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
	process.exitCode = 1;
});
