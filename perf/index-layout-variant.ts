import * as rdfjs from '@rdfjs/types';
import { Store } from '@faubulous/mentor-rdf';
import { DataFactory } from 'rdf-data-factory';
import { InlineLeafNestedMapIndex } from './inline-leaf-nested-map-index';
import { IRdfStoreIndex, IRdfStoreOptions, RdfStore, RdfStoreIndexNestedMapQuoted, RdfStoreIndexNestedRecordQuoted, RdfStoreIndexSortedBlocks, TermDictionaryNumberRecordFullTerms, TermDictionaryQuotedIndexed } from 'rdf-stores';

/**
 * The name of a quad component as rdf-stores spells it.
 */
export type QuadComponent = 'subject' | 'predicate' | 'object' | 'graph';

/**
 * The index structures: the bundled nested Maps (`createDefault`), nested
 * records (plain objects) and sorted blocks of quads in flat Int32Arrays
 * (`createOrdered`), and the prototype {@link InlineLeafNestedMapIndex}.
 */
export type IndexStructure = 'nested-map' | 'nested-record' | 'sorted-blocks' | 'inline-leaf';

/**
 * The marks of the structures other than nested Maps in variant descriptions.
 */
const STRUCTURE_MARKS: Record<IndexStructure, string> = { 'nested-map': '', 'nested-record': ' (record)', 'sorted-blocks': ' (sorted blocks)', 'inline-leaf': ' (inline leaf)' };

/**
 * The components in SPOG order, the order of the bits in rdf-stores' best-index lookup table.
 */
const QUAD_COMPONENTS: QuadComponent[] = ['subject', 'predicate', 'object', 'graph'];

/**
 * The index of a store that answers a pattern, and how much of it a lookup walks.
 */
export interface IndexPlan {
	/**
	 * The component order of the chosen index, as letters (e.g. `GSPO`).
	 */
	order: string;

	/**
	 * The unbound components the index iterates before the last bound one, as
	 * letters; empty when the bound components are a prefix of the index, so the
	 * lookup only walks matching entries.
	 */
	fannedOut: string;
}

/**
 * An rdf-stores index layout for Mentor's store: the same term dictionary and
 * data factory as `RdfStore.createDefault()`; the index combinations differ,
 * and each index is a nested Map as in `createDefault()` unless a structure is given.
 */
export class IndexLayoutVariant {
	/**
	 * Creates a variant.
	 * @param name The short name of the variant in the result tables (A, B, ...).
	 * @param combinations The component orders of the indexes.
	 * @param structures The structure of each index, nested Maps by default.
	 */
	constructor(
		readonly name: string,
		readonly combinations: QuadComponent[][],
		readonly structures: IndexStructure[] = combinations.map(() => 'nested-map')
	) { }

	/**
	 * The component orders as letters, e.g. `GSPO, GPOS, GOSP`.
	 */
	get description(): string {
		return this.combinations.map((order, index) => IndexLayoutVariant.toLetters(order) + STRUCTURE_MARKS[this.structures[index]]).join(', ');
	}

	/**
	 * Creates an empty rdf-stores store with the indexes of this variant.
	 * @returns The store.
	 */
	createRdfStore(): RdfStore<number, rdfjs.Quad> {
		let nextIndex = 0;

		// rdf-stores calls the constructor once per index, in the order of the combinations.
		const store = new RdfStore<number, rdfjs.Quad>({
			indexCombinations: this.combinations,
			indexConstructor: options => this._createIndex(this.structures[nextIndex++], options),
			dictionary: new TermDictionaryQuotedIndexed(new TermDictionaryNumberRecordFullTerms()),
			dataFactory: new DataFactory()
		});

		this._verifyStructures(store);

		return store;
	}

	/**
	 * Creates one index of a structure.
	 */
	private _createIndex(structure: IndexStructure, options: IRdfStoreOptions<number, rdfjs.Quad>): IRdfStoreIndex<number, boolean> {
		if (structure === 'sorted-blocks') {
			return new RdfStoreIndexSortedBlocks(options);
		}

		if (structure === 'inline-leaf') {
			return new InlineLeafNestedMapIndex(options);
		}

		if (structure === 'nested-record') {
			return new RdfStoreIndexNestedRecordQuoted(options) as unknown as IRdfStoreIndex<number, boolean>;
		}

		return new RdfStoreIndexNestedMapQuoted(options);
	}

	/**
	 * Verifies that each index of a store has the intended structure and order.
	 * @throws When the constructor calls did not follow the order of the combinations.
	 */
	private _verifyStructures(store: RdfStore<number, rdfjs.Quad>): void {
		const classes: Record<IndexStructure, abstract new (...args: never[]) => unknown> = { 'nested-map': RdfStoreIndexNestedMapQuoted, 'nested-record': RdfStoreIndexNestedRecordQuoted, 'sorted-blocks': RdfStoreIndexSortedBlocks, 'inline-leaf': InlineLeafNestedMapIndex };
		const wrapped = (store as unknown as { indexesWrapped: { index: object; componentOrder: QuadComponent[] }[] }).indexesWrapped;

		wrapped.forEach((entry, index) => {
			const expected = classes[this.structures[index]];

			if (entry.index.constructor !== expected || entry.componentOrder !== this.combinations[index]) {
				throw new Error(`Variant ${this.name}: index ${index} is ${entry.index.constructor.name}, expected ${expected.name}.`);
			}
		});
	}

	/**
	 * Replaces the rdf-stores store inside a Mentor store with an empty one of
	 * this variant. Only for an empty Mentor store, before anything is loaded;
	 * Mentor's `Store.clear()` would put the default layout back.
	 * @param store The Mentor store.
	 */
	install(store: Store): void {
		const internals = store as unknown as { _store: RdfStore<number, rdfjs.Quad>; _ds: rdfjs.DatasetCore };

		if (internals._store.size > 0) {
			throw new Error('The index layout can only be installed into an empty store.');
		}

		internals._store = this.createRdfStore();
		internals._ds = internals._store.asDataset();
	}

	/**
	 * Verifies that a Mentor store holds an rdf-stores store with this variant's indexes.
	 * @param store The Mentor store.
	 * @throws When the store has other indexes, e.g. after `Store.clear()`.
	 */
	verify(store: Store): void {
		const orders = (store as unknown as { _store: { indexesWrappedComponentOrders: QuadComponent[][] } })._store.indexesWrappedComponentOrders;
		const actual = orders.map(order => IndexLayoutVariant.toLetters(order)).join(', ');
		const expected = this.combinations.map(order => IndexLayoutVariant.toLetters(order)).join(', ');

		if (actual !== expected) {
			throw new Error(`Variant ${this.name} expected indexes ${expected}, the store has ${actual}.`);
		}
	}

	/**
	 * Returns the index rdf-stores picks for a pattern and the components it
	 * iterates before reaching the last bound component.
	 * @param bound The components the pattern binds.
	 * @returns The plan.
	 */
	getIndexPlan(bound: QuadComponent[]): IndexPlan {
		const store = this.createRdfStore() as unknown as { bestIndexLookup: Uint8Array };
		const mask = QUAD_COMPONENTS.reduce((sum, component, bit) => bound.includes(component) ? sum | (1 << bit) : sum, 0);
		const order = this.combinations[store.bestIndexLookup[mask]];
		const lastBound = Math.max(-1, ...bound.map(component => order.indexOf(component)));
		const fannedOut = order.slice(0, lastBound + 1).filter(component => !bound.includes(component));

		return { order: IndexLayoutVariant.toLetters(order), fannedOut: IndexLayoutVariant.toLetters(fannedOut) };
	}

	/**
	 * Names a pattern in SPOG order, bound components by their initial and
	 * unbound ones as `?`, e.g. `(s,p,?,g)`.
	 * @param bound The bound components.
	 * @returns The name.
	 */
	static toPatternName(bound: QuadComponent[]): string {
		return `(${QUAD_COMPONENTS.map(component => bound.includes(component) ? component[0] : '?').join(',')})`;
	}

	/**
	 * Returns the 16 patterns a lookup can have, as bound components, unbound graph first.
	 * @returns The bound components per pattern.
	 */
	static getAllPatterns(): QuadComponent[][] {
		const patterns = Array.from({ length: 16 }, (_, mask) => QUAD_COMPONENTS.filter((_component, bit) => (mask & (1 << bit)) !== 0));

		return patterns.sort((left, right) => Number(left.includes('graph')) - Number(right.includes('graph')));
	}

	/**
	 * Spells component names as letters.
	 * @param components The components.
	 * @returns The letters, e.g. `GSPO`.
	 */
	static toLetters(components: QuadComponent[]): string {
		return components.map(component => component[0].toUpperCase()).join('');
	}
}

/**
 * The index orders of variant G and its compact structures, in this order:
 * rdf-stores prefers the earlier index on ties, so (g,s,…) goes to SPOG and
 * (g,…) without a subject to GPOS.
 */
const G_COMBINATIONS: QuadComponent[][] = [['subject', 'predicate', 'object', 'graph'], ['graph', 'predicate', 'object', 'subject'], ['predicate', 'object', 'subject', 'graph'], ['object', 'subject', 'predicate', 'graph']];

/**
 * The measured variants: A is rdf-stores' default and Mentor's layout today;
 * the G variants after G keep its orders with more compact structures.
 */
export const INDEX_LAYOUT_VARIANTS: IndexLayoutVariant[] = [
	new IndexLayoutVariant('A', [['graph', 'subject', 'predicate', 'object'], ['graph', 'predicate', 'object', 'subject'], ['graph', 'object', 'subject', 'predicate']]),
	new IndexLayoutVariant('B', [['graph', 'subject', 'predicate', 'object'], ['subject', 'predicate', 'object', 'graph'], ['predicate', 'object', 'subject', 'graph'], ['object', 'subject', 'predicate', 'graph']]),
	new IndexLayoutVariant('C', [['graph', 'subject', 'predicate', 'object'], ['subject', 'predicate', 'object', 'graph'], ['predicate', 'object', 'subject', 'graph']]),
	new IndexLayoutVariant('D', [['subject', 'predicate', 'object', 'graph'], ['predicate', 'object', 'subject', 'graph'], ['object', 'subject', 'predicate', 'graph']]),
	new IndexLayoutVariant('E', [['graph', 'subject', 'predicate', 'object'], ['graph', 'predicate', 'object', 'subject'], ['subject', 'predicate', 'object', 'graph'], ['predicate', 'object', 'subject', 'graph']]),
	new IndexLayoutVariant('F', [['graph', 'subject', 'predicate', 'object'], ['graph', 'predicate', 'object', 'subject'], ['subject', 'predicate', 'object', 'graph']]),
	new IndexLayoutVariant('G', G_COMBINATIONS),
	new IndexLayoutVariant('H', [['graph', 'subject', 'predicate', 'object'], ['graph', 'predicate', 'object', 'subject'], ['graph', 'object', 'subject', 'predicate'], ['subject', 'predicate', 'object', 'graph']]),
	new IndexLayoutVariant('G-inline', G_COMBINATIONS, ['inline-leaf', 'nested-map', 'inline-leaf', 'inline-leaf']),
	new IndexLayoutVariant('G-sorted', G_COMBINATIONS, ['sorted-blocks', 'nested-map', 'sorted-blocks', 'sorted-blocks']),
	new IndexLayoutVariant('G-record', G_COMBINATIONS, ['nested-record', 'nested-map', 'nested-record', 'nested-record']),
	new IndexLayoutVariant('G-sorted-all', G_COMBINATIONS, ['sorted-blocks', 'sorted-blocks', 'sorted-blocks', 'sorted-blocks'])
];

/**
 * Returns the variants named in `PERF_VARIANTS` (comma-separated), all by default.
 * @returns The variants.
 */
export function selectIndexLayoutVariants(): IndexLayoutVariant[] {
	const names = (process.env.PERF_VARIANTS ?? '').split(',').filter(name => name.length > 0);

	const defaults = INDEX_LAYOUT_VARIANTS.filter(variant => variant.structures.every(structure => structure === 'nested-map'));

	return names.length === 0 ? defaults : names.map(name => INDEX_LAYOUT_VARIANTS.find(variant => variant.name === name)!).filter(variant => variant !== undefined);
}
