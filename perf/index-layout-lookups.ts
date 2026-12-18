import * as rdfjs from '@rdfjs/types';
import { Store } from '@faubulous/mentor-rdf';
import { DataFactory } from 'rdf-data-factory';
import { IndexLayoutVariant, QuadComponent } from './index-layout-variant';

const factory = new DataFactory();

const RDF_TYPE = factory.namedNode('http://www.w3.org/1999/02/22-rdf-syntax-ns#type');

/**
 * The terms of one lookup; null components are unbound.
 */
export interface LookupCase {
	subject: rdfjs.Term | null;
	predicate: rdfjs.Term | null;
	object: rdfjs.Term | null;
	graph: rdfjs.Term | null;
}

/**
 * How a lookup is done: read every result, count with `countQuads`, or for a
 * set of graphs one unbound read filtered by graph or one read per graph.
 */
export type LookupMode = 'direct' | 'count' | 'filtered' | 'per-graph';

/**
 * A set of graphs a union lookup is restricted to.
 */
export interface GraphSet {
	/**
	 * The name of the set in the result tables.
	 */
	name: string;

	/**
	 * The graph URIs, for filtering.
	 */
	uris: Set<string>;

	/**
	 * The graph terms, for looping.
	 */
	terms: rdfjs.NamedNode[];
}

/**
 * A measured lookup pattern with its sampled cases.
 */
export interface LookupPattern {
	/**
	 * The name in the result tables, e.g. `(s,p,?)` or `(g,s,?,?)`.
	 */
	name: string;

	/**
	 * The components a case binds; with a graph set, the graph is bound per graph when looping.
	 */
	bound: QuadComponent[];

	/**
	 * Direct, or for a graph set: one unbound lookup filtered by graph, or one lookup per graph.
	 */
	mode: LookupMode;

	/**
	 * The graphs of a restricted union.
	 */
	graphSet?: GraphSet;

	/**
	 * The sampled terms.
	 */
	cases: LookupCase[];
}

/**
 * Draws lookup cases from the asserted statements of a loaded corpus with a
 * seeded generator, so that every variant runs the same lookups, and runs a
 * lookup against Mentor's store, reading every result.
 */
export class IndexLayoutLookups {
	private _state: number;

	/**
	 * @param _quads The asserted statements of the files, with their graphs.
	 * @param _caseCount The number of cases per pattern.
	 * @param seed The seed of the generator.
	 */
	constructor(private readonly _quads: rdfjs.Quad[], private readonly _caseCount: number, seed = 7) {
		this._state = seed;
	}

	/**
	 * Creates a pattern per mask of bound components (all 16), with terms taken
	 * from sampled statements so every lookup finds at least one; only the graph
	 * mask draws graphs uniformly from the files, and the all-unbound mask runs
	 * `fullScanCaseCount` cases. Adds `rdf:type` with a class drawn uniformly
	 * from the distinct classes, over all graphs and in one graph.
	 * @param fileGraphs The graph URIs of the files.
	 * @param mode Read every result or count.
	 * @param fullScanCaseCount The number of cases of the all-unbound pattern.
	 * @returns The patterns.
	 */
	createMaskPatterns(fileGraphs: string[], mode: LookupMode, fullScanCaseCount: number): LookupPattern[] {
		const quads = this._sample(this._quads);
		const graphs = this._sample(fileGraphs).map(uri => factory.namedNode(uri));
		const typeCases = this._sampleTypeQuads().map(quad => this._case(quad, ['predicate', 'object', 'graph']));
		const patterns: LookupPattern[] = IndexLayoutVariant.getAllPatterns().map(bound => {
			const onlyGraph = bound.length === 1 && bound[0] === 'graph';
			const cases = onlyGraph
				? graphs.map(graph => ({ subject: null, predicate: null, object: null, graph }))
				: quads.map(quad => this._case(quad, bound));

			return { name: IndexLayoutVariant.toPatternName(bound), bound, mode, cases: bound.length === 0 ? cases.slice(0, fullScanCaseCount) : cases };
		});

		patterns.push(
			{ name: '(?,rdf:type,C,?)', bound: ['predicate', 'object'], mode, cases: typeCases.map(item => ({ ...item, graph: null })) },
			{ name: '(?,rdf:type,C,g)', bound: ['predicate', 'object', 'graph'], mode, cases: typeCases }
		);

		return patterns;
	}

	/**
	 * Samples IRIs that are objects of statements, for incoming-link queries.
	 * @returns The IRIs.
	 */
	sampleObjectIris(): rdfjs.NamedNode[] {
		const iriQuads = this._quads.filter(quad => quad.object.termType === 'NamedNode');

		return this._sample(iriQuads).map(quad => quad.object as rdfjs.NamedNode);
	}

	/**
	 * Samples classes uniformly from the distinct objects of `rdf:type`.
	 * @returns The classes.
	 */
	sampleClasses(): rdfjs.NamedNode[] {
		return this._sampleTypeQuads().map(quad => quad.object as rdfjs.NamedNode);
	}

	/**
	 * Creates the patterns of unions restricted to a set of graphs, once filtered and once per graph.
	 * @param graphSet The graphs.
	 * @returns The patterns.
	 */
	createRestrictedPatterns(graphSet: GraphSet): LookupPattern[] {
		const quads = this._sample(this._quads);
		const typeQuads = this._sampleTypeQuads();
		const shapes: [string, QuadComponent[], LookupCase[]][] = [
			['s,?,?', ['subject'], quads.map(quad => this._case(quad, ['subject']))],
			['s,p,?', ['subject', 'predicate'], quads.map(quad => this._case(quad, ['subject', 'predicate']))],
			['?,p,o', ['predicate', 'object'], quads.map(quad => this._case(quad, ['predicate', 'object']))],
			['?,rdf:type,C', ['predicate', 'object'], typeQuads.map(quad => this._case(quad, ['predicate', 'object']))]
		];

		return shapes.flatMap(([name, bound, cases]) => (['filtered', 'per-graph'] as LookupMode[]).map(mode => ({
			name: `(${name},?) over ${graphSet.name}, ${mode}`,
			bound: mode === 'per-graph' ? [...bound, 'graph'] as QuadComponent[] : bound,
			mode,
			graphSet,
			cases: cases.map(item => ({ ...item, graph: null }))
		})));
	}

	/**
	 * Runs one case of a pattern and reads every result.
	 * @param store Mentor's store.
	 * @param pattern The pattern.
	 * @param item The case.
	 * @returns The number of results.
	 */
	static run(store: Store, pattern: LookupPattern, item: LookupCase): number {
		let count = 0;

		if (pattern.mode === 'count') {
			return store.countQuads(item.subject, item.predicate, item.object, item.graph);
		}

		if (pattern.mode === 'direct') {
			for (const _quad of store.matchQuads(item.subject, item.predicate, item.object, item.graph)) {
				count++;
			}
		} else if (pattern.mode === 'filtered') {
			const uris = pattern.graphSet!.uris;

			for (const quad of store.matchQuads(item.subject, item.predicate, item.object, null)) {
				if (uris.has(quad.graph.value)) {
					count++;
				}
			}
		} else {
			for (const graph of pattern.graphSet!.terms) {
				for (const _quad of store.matchQuads(item.subject, item.predicate, item.object, graph)) {
					count++;
				}
			}
		}

		return count;
	}

	/**
	 * Samples `rdf:type` statements: a class drawn uniformly from the distinct
	 * classes, then one of its statements, so that a few huge classes do not dominate.
	 */
	private _sampleTypeQuads(): rdfjs.Quad[] {
		const byClass = new Map<string, rdfjs.Quad[]>();

		for (const quad of this._quads) {
			if (quad.predicate.equals(RDF_TYPE)) {
				const list = byClass.get(quad.object.value) ?? [];

				list.push(quad);
				byClass.set(quad.object.value, list);
			}
		}

		const classes = [...byClass.values()];

		return Array.from({ length: this._caseCount }, () => this._pick(this._pick(classes)));
	}

	/**
	 * Creates a case from a statement, binding the given components.
	 */
	private _case(quad: rdfjs.Quad, bound: QuadComponent[]): LookupCase {
		return {
			subject: bound.includes('subject') ? quad.subject : null,
			predicate: bound.includes('predicate') ? quad.predicate : null,
			object: bound.includes('object') ? quad.object : null,
			graph: bound.includes('graph') ? quad.graph : null
		};
	}

	/**
	 * Draws the configured number of items with replacement.
	 */
	private _sample<T>(items: T[]): T[] {
		return Array.from({ length: this._caseCount }, () => this._pick(items));
	}

	/**
	 * Draws one item.
	 */
	private _pick<T>(items: T[]): T {
		return items[Math.floor(this._next() * items.length)];
	}

	/**
	 * Returns the next number in [0, 1) of a mulberry32 generator.
	 */
	private _next(): number {
		this._state = (this._state + 0x6D2B79F5) | 0;

		let value = this._state;

		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);

		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	}
}
