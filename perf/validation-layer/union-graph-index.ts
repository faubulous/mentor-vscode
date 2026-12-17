import * as rdfjs from '@rdfjs/types';
import { DataFactory } from 'rdf-data-factory';
import { RdfStore, RdfStoreIndexNestedMapQuoted, TermDictionaryNumberRecordFullTerms, TermDictionaryQuotedIndexed } from 'rdf-stores';

const factory = new DataFactory();

/**
 * A read-only dataset over a separate index of the workspace graph's triples,
 * without the graph: the indexes start with subject, predicate or object, so
 * a lookup costs the same however many files the workspace has. Mentor's store
 * indexes graph first (rdf-stores' default GSPO, GPOS, GOSP), so a lookup over
 * all graphs visits every graph.
 *
 * A copy of the statements, kept up to date by {@link add} and {@link delete};
 * a triple asserted in two files is held once, and removing it from one file
 * removes it (a shortcut of the spike).
 */
export class UnionGraphIndex implements rdfjs.DatasetCore {
	/**
	 * Creates a view of an index narrowed to a pattern.
	 * @param _store The index.
	 * @param _subject The subject, or null.
	 * @param _predicate The predicate, or null.
	 * @param _object The object, or null.
	 * @param _isEmpty Whether the view is known to match nothing.
	 */
	private constructor(
		private readonly _store: RdfStore<number, rdfjs.Quad>,
		private readonly _subject: rdfjs.Term | null = null,
		private readonly _predicate: rdfjs.Term | null = null,
		private readonly _object: rdfjs.Term | null = null,
		private readonly _isEmpty = false
	) { }

	/**
	 * Builds an index of statements.
	 * @param quads The statements; their graphs are dropped.
	 * @returns The index.
	 */
	static build(quads: Iterable<rdfjs.Quad>): UnionGraphIndex {
		const store = new RdfStore<number, rdfjs.Quad>({
			indexCombinations: [
				['subject', 'predicate', 'object', 'graph'],
				['predicate', 'object', 'subject', 'graph'],
				['object', 'subject', 'predicate', 'graph']
			],
			indexConstructor: options => new RdfStoreIndexNestedMapQuoted(options),
			dictionary: new TermDictionaryQuotedIndexed(new TermDictionaryNumberRecordFullTerms()),
			dataFactory: factory
		});
		const index = new UnionGraphIndex(store);

		for (const quad of quads) {
			index.add(quad);
		}

		return index;
	}

	/**
	 * The number of statements in the view.
	 */
	get size(): number {
		return this._isEmpty ? 0 : this._store.countQuads(this._subject, this._predicate, this._object, null);
	}

	/**
	 * Adds a statement, without its graph.
	 * @param quad The statement.
	 */
	add(quad: rdfjs.Quad): this {
		this._store.addQuad(factory.quad(quad.subject, quad.predicate, quad.object));

		return this;
	}

	/**
	 * Removes a statement, without its graph.
	 * @param quad The statement.
	 */
	delete(quad: rdfjs.Quad): this {
		this._store.removeQuad(factory.quad(quad.subject, quad.predicate, quad.object));

		return this;
	}

	/**
	 * Indicates whether the index holds a statement.
	 * @param quad The statement.
	 * @returns `true` when found.
	 */
	has(quad: rdfjs.Quad): boolean {
		return this._store.countQuads(quad.subject, quad.predicate, quad.object, null) > 0;
	}

	/**
	 * Narrows the view to a pattern; the graph is ignored.
	 * @param subject The subject, or null for any.
	 * @param predicate The predicate, or null for any.
	 * @param object The object, or null for any.
	 * @returns The narrowed view.
	 */
	match(subject?: rdfjs.Term | null, predicate?: rdfjs.Term | null, object?: rdfjs.Term | null, _graph?: rdfjs.Term | null): UnionGraphIndex {
		const conflicts = this._conflicts(this._subject, subject) || this._conflicts(this._predicate, predicate) || this._conflicts(this._object, object);

		return new UnionGraphIndex(this._store, subject ?? this._subject, predicate ?? this._predicate, object ?? this._object, this._isEmpty || conflicts);
	}

	/**
	 * Iterates the statements of the view.
	 */
	*[Symbol.iterator](): Iterator<rdfjs.Quad> {
		if (!this._isEmpty) {
			yield* this._store.readQuads(this._subject, this._predicate, this._object, null);
		}
	}

	/**
	 * Indicates whether a narrowing term conflicts with the current one.
	 */
	private _conflicts(current: rdfjs.Term | null, incoming: rdfjs.Term | null | undefined): boolean {
		return current !== null && incoming !== null && incoming !== undefined && !current.equals(incoming);
	}
}
