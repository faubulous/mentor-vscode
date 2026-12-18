import * as rdfjs from '@rdfjs/types';
import { computeEndDepth, EncodedQuadTerms, encodeOptionalTerms, IRdfStoreIndex, IRdfStoreOptions, ITermDictionary, QuadPatternTerms, QuadTerms } from 'rdf-stores';

/**
 * The last level of a path: one key stored inline, or a set once a second key is added.
 */
type Leaf = number | Set<number>;

/**
 * A node of the walk used by the term enumeration methods: a nested Map above
 * the last level, a leaf at it.
 */
type WalkNode = Map<number, unknown> | Leaf;

/**
 * A prototype rdf-stores index of nested Maps whose last level keeps a single
 * key inline instead of a one-entry Map. In a graph-last order (SPOG, POSG,
 * OSPG) the last level holds the graphs of a statement, and almost every
 * statement is in exactly one graph, so the third level maps a term directly
 * to that graph's id; a second graph turns the leaf into a Set, and removing
 * back to one graph turns it into a number again.
 *
 * Same contract as `RdfStoreIndexNestedMap` (values are not kept: every quad
 * maps to `true`). Reads, counts and membership checks are written out per
 * level as there; the term enumeration methods (`findTerms`, `countTerms`)
 * walk generically. Quoted triple patterns are left to the store's filtering.
 */
export class InlineLeafNestedMapIndex implements IRdfStoreIndex<number, boolean> {
	/**
	 * The index leaves quoted triple filtering to the store.
	 */
	readonly features = { quotedTripleFiltering: false };

	private readonly _dictionary: ITermDictionary<number>;

	private readonly _root = new Map<number, Map<number, Map<number, Leaf>>>();

	/**
	 * Creates an empty index.
	 * @param options The store options; only the dictionary is used.
	 */
	constructor(options: IRdfStoreOptions<number, rdfjs.Quad>) {
		this._dictionary = options.dictionary;
	}

	/**
	 * Adds a quad, encoded in the index's component order.
	 * @param terms The encoded quad.
	 * @returns `true` if the quad was not in the index yet.
	 */
	set(terms: EncodedQuadTerms<number>): boolean {
		let map1 = this._root.get(terms[0]);

		if (!map1) {
			map1 = new Map();
			this._root.set(terms[0], map1);
		}

		let map2 = map1.get(terms[1]);

		if (!map2) {
			map2 = new Map();
			map1.set(terms[1], map2);
		}

		const leaf = map2.get(terms[2]);

		if (leaf === undefined) {
			map2.set(terms[2], terms[3]);

			return true;
		}

		return this._addToLeaf(map2, terms[2], leaf, terms[3]);
	}

	/**
	 * Removes a quad, encoded in the index's component order, and the levels it leaves empty.
	 * @param terms The encoded quad.
	 * @returns `true` if the quad was in the index.
	 */
	remove(terms: EncodedQuadTerms<number>): boolean {
		const map1 = this._root.get(terms[0]);
		const map2 = map1?.get(terms[1]);
		const leaf = map2?.get(terms[2]);

		if (leaf === undefined || !this._removeFromLeaf(map2!, terms[2], leaf, terms[3])) {
			return false;
		}

		if (map2!.size === 0) {
			map1!.delete(terms[1]);

			if (map1!.size === 0) {
				this._root.delete(terms[0]);
			}
		}

		return true;
	}

	/**
	 * Returns `true` if the quad is in the index.
	 * @param key The quad terms in the index's component order.
	 * @returns `true`, or undefined when absent.
	 */
	get(key: QuadTerms): boolean | undefined {
		const encoded = encodeOptionalTerms(key as QuadPatternTerms, this._dictionary);

		if (!encoded || encoded.includes(undefined)) {
			return undefined;
		}

		return this.getEncoded(encoded as EncodedQuadTerms<number>);
	}

	/**
	 * Returns `true` if the encoded quad is in the index.
	 * @param ids The encoded quad in the index's component order.
	 * @returns `true`, or undefined when absent.
	 */
	getEncoded(ids: EncodedQuadTerms<number>): boolean | undefined {
		return this._hasExact(ids) ? true : undefined;
	}

	/**
	 * Finds the quads that match a pattern.
	 * @param terms The pattern in the index's component order; undefined components are unbound.
	 * @returns The matching quads in the index's component order.
	 */
	*find(terms: QuadPatternTerms): IterableIterator<QuadTerms> {
		const ids = encodeOptionalTerms(terms, this._dictionary);

		if (!ids) {
			return;
		}

		if (ids.every(id => id !== undefined)) {
			if (this._hasExact(ids as EncodedQuadTerms<number>)) {
				yield terms as QuadTerms;
			}

			return;
		}

		const dictionary = this._dictionary;

		for (const [key1, map1] of this._select(this._root, ids[0])) {
			const term0 = terms[0] ?? dictionary.decode(key1);

			for (const [key2, map2] of this._select(map1, ids[1])) {
				const term1 = terms[1] ?? dictionary.decode(key2);

				for (const [key3, leaf] of this._select(map2, ids[2])) {
					const term2 = terms[2] ?? dictionary.decode(key3);

					for (const key4 of this._leafKeys(leaf, ids[3])) {
						yield [term0, term1, term2, terms[3] ?? dictionary.decode(key4)];
					}
				}
			}
		}
	}

	/**
	 * Finds the encoded quads that match an encoded pattern.
	 * @param ids The encoded pattern in the index's component order.
	 * @returns The matching encoded quads in the index's component order.
	 */
	*findEncoded(ids: EncodedQuadTerms<number | undefined>): IterableIterator<EncodedQuadTerms<number>> {
		for (const [key1, map1] of this._select(this._root, ids[0])) {
			for (const [key2, map2] of this._select(map1, ids[1])) {
				for (const [key3, leaf] of this._select(map2, ids[2])) {
					for (const key4 of this._leafKeys(leaf, ids[3])) {
						yield [key1, key2, key3, key4];
					}
				}
			}
		}
	}

	/**
	 * Counts the quads that match a pattern.
	 * @param terms The pattern in the index's component order.
	 * @returns The number of matching quads.
	 */
	count(terms: QuadPatternTerms): number {
		const ids = encodeOptionalTerms(terms, this._dictionary);

		if (!ids) {
			return 0;
		}

		let count = 0;

		for (const [, map1] of this._select(this._root, ids[0])) {
			for (const [, map2] of this._select(map1, ids[1])) {
				for (const [, leaf] of this._select(map2, ids[2])) {
					count += ids[3] === undefined ? this._leafSize(leaf) : (this._leafHas(leaf, ids[3]) ? 1 : 0);
				}
			}
		}

		return count;
	}

	/**
	 * Finds the distinct combinations of the matched components, as `RdfStoreIndexNestedMap.findTerms`.
	 * @param matchTerms Which components, in index order, to return.
	 * @param filterTerms The encoded terms the components are filtered by.
	 * @returns The combinations.
	 */
	findTerms(matchTerms: boolean[], filterTerms?: EncodedQuadTerms<number | undefined>): IterableIterator<number[]> {
		return this._findTermsInner(0, computeEndDepth(matchTerms, filterTerms), this._root, matchTerms, [], filterTerms);
	}

	/**
	 * Counts the distinct combinations of the matched components, as `RdfStoreIndexNestedMap.countTerms`.
	 * @param matchTerms Which components, in index order, to count.
	 * @param filterTerms The encoded terms the components are filtered by.
	 * @returns The number of combinations.
	 */
	countTerms(matchTerms: boolean[], filterTerms?: EncodedQuadTerms<number | undefined>): number {
		let count = 0;

		for (const _terms of this.findTerms(matchTerms, filterTerms)) {
			count++;
		}

		return count;
	}

	/**
	 * Counts the leaves that hold more than one key (statements in two or more graphs).
	 * @returns The number of set leaves.
	 */
	countSetLeaves(): number {
		let count = 0;

		for (const map1 of this._root.values()) {
			for (const map2 of map1.values()) {
				for (const leaf of map2.values()) {
					count += typeof leaf === 'number' ? 0 : 1;
				}
			}
		}

		return count;
	}

	/**
	 * Returns the leaf of a path, for tests of the representation.
	 * @param ids The first three encoded components in index order.
	 * @returns The leaf, or undefined.
	 */
	getLeaf(ids: [number, number, number]): Leaf | undefined {
		return this._root.get(ids[0])?.get(ids[1])?.get(ids[2]);
	}

	/**
	 * Adds a key to an existing leaf, turning a single key into a set.
	 */
	private _addToLeaf(map2: Map<number, Leaf>, key: number, leaf: Leaf, value: number): boolean {
		if (typeof leaf === 'number') {
			if (leaf === value) {
				return false;
			}

			map2.set(key, new Set([leaf, value]));

			return true;
		}

		if (leaf.has(value)) {
			return false;
		}

		leaf.add(value);

		return true;
	}

	/**
	 * Removes a key from a leaf, turning a set of one back into a single key and
	 * removing an emptied leaf from its level.
	 */
	private _removeFromLeaf(map2: Map<number, Leaf>, key: number, leaf: Leaf, value: number): boolean {
		if (typeof leaf === 'number') {
			if (leaf !== value) {
				return false;
			}

			map2.delete(key);

			return true;
		}

		if (!leaf.delete(value)) {
			return false;
		}

		if (leaf.size === 1) {
			map2.set(key, leaf.values().next().value!);
		}

		return true;
	}

	/**
	 * Checks a fully bound encoded quad.
	 */
	private _hasExact(ids: EncodedQuadTerms<number>): boolean {
		const leaf = this._root.get(ids[0])?.get(ids[1])?.get(ids[2]);

		return leaf !== undefined && this._leafHas(leaf, ids[3]);
	}

	/**
	 * Returns the entries of a level: all of them, or the one of a bound key.
	 */
	private _select<T>(map: Map<number, T>, id: number | undefined): Iterable<[number, T]> {
		if (id === undefined) {
			return map.entries();
		}

		const child = map.get(id);

		return child === undefined ? [] : [[id, child]];
	}

	/**
	 * Returns the keys of a leaf: all of them, or the bound one if present.
	 */
	private _leafKeys(leaf: Leaf, id: number | undefined): Iterable<number> {
		if (id !== undefined) {
			return this._leafHas(leaf, id) ? [id] : [];
		}

		return typeof leaf === 'number' ? [leaf] : leaf;
	}

	/**
	 * Indicates whether a leaf holds a key.
	 */
	private _leafHas(leaf: Leaf, id: number): boolean {
		return typeof leaf === 'number' ? leaf === id : leaf.has(id);
	}

	/**
	 * Returns the number of keys in a leaf.
	 */
	private _leafSize(leaf: Leaf): number {
		return typeof leaf === 'number' ? 1 : leaf.size;
	}

	/**
	 * Returns the children of a node of the walk: entries of a Map above the
	 * last level, keys of a leaf (with no child) at it.
	 */
	private _children(node: WalkNode, depth: number): Iterable<[number, WalkNode | undefined]> {
		if (depth < 3) {
			return (node as Map<number, WalkNode>).entries();
		}

		return [...this._leafKeys(node as Leaf, undefined)].map(key => [key, undefined] as [number, undefined]);
	}

	/**
	 * Returns the child of a node of the walk for a key, or null when absent.
	 */
	private _child(node: WalkNode, depth: number, key: number): WalkNode | undefined | null {
		if (depth < 3) {
			const child = (node as Map<number, WalkNode>).get(key);

			return child === undefined ? null : child;
		}

		return this._leafHas(node as Leaf, key) ? undefined : null;
	}

	/**
	 * Indicates whether a path through the filtered components exists below a node.
	 */
	private _existsPath(depth: number, endDepth: number, node: WalkNode | undefined, filterTerms?: (number | undefined)[]): boolean {
		if (depth >= endDepth) {
			return true;
		}

		const filterTerm = filterTerms?.[depth];

		if (filterTerm !== undefined) {
			const child = this._child(node!, depth, filterTerm);

			return child !== null && this._existsPath(depth + 1, endDepth, child, filterTerms);
		}

		for (const [, child] of this._children(node!, depth)) {
			if (this._existsPath(depth + 1, endDepth, child, filterTerms)) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Walks the levels for {@link findTerms}, as `RdfStoreIndexNestedMap.findTermsInner`.
	 */
	private *_findTermsInner(depth: number, endDepth: number, node: WalkNode | undefined, matchTerms: boolean[], partialResult: number[], filterTerms?: (number | undefined)[]): IterableIterator<number[]> {
		if (depth >= endDepth) {
			yield [...partialResult];

			return;
		}

		const isMatch = depth < matchTerms.length && matchTerms[depth];
		const deepFilter = depth === matchTerms.length - 1 && endDepth > matchTerms.length;
		const filterTerm = filterTerms?.[depth];
		const entries = filterTerm === undefined ? this._children(node!, depth) : this._filteredChild(node!, depth, filterTerm);

		for (const [key, child] of entries) {
			if (!isMatch) {
				yield* this._findTermsInner(depth + 1, endDepth, child, matchTerms, partialResult, filterTerms);

				continue;
			}

			if (deepFilter && !this._existsPath(depth + 1, endDepth, child, filterTerms)) {
				continue;
			}

			partialResult.push(key);

			if (deepFilter) {
				yield [...partialResult];
			} else {
				yield* this._findTermsInner(depth + 1, endDepth, child, matchTerms, partialResult, filterTerms);
			}

			partialResult.pop();
		}
	}

	/**
	 * Returns the child of a bound key as an entry list of zero or one entries.
	 */
	private _filteredChild(node: WalkNode, depth: number, key: number): [number, WalkNode | undefined][] {
		const child = this._child(node, depth, key);

		return child === null ? [] : [[key, child]];
	}
}
