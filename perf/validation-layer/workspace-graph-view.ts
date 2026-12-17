import * as rdfjs from '@rdfjs/types';
import { Store } from '@faubulous/mentor-rdf';

/**
 * A read-only dataset over the workspace graph: the union of the asserted
 * statements of the graphs in a set (workspace files and framework
 * vocabularies), read from the store with one index lookup per pattern and
 * filtered by graph. Shapes graphs and inference graphs are left out because
 * they are not in the set.
 *
 * The same statement asserted in two files is returned twice; the spike corpus
 * has no such statements.
 */
export class WorkspaceGraphView implements rdfjs.DatasetCore {
	private _cachedSize: number | undefined;

	private _cachedSizeVersion = -1;

	/**
	 * Creates a view of the given graphs.
	 * @param _store The store holding the graphs.
	 * @param _graphUris The URIs of the graphs in the workspace graph; the set is live.
	 * @param _subject The subject the view is narrowed to, or null.
	 * @param _predicate The predicate the view is narrowed to, or null.
	 * @param _object The object the view is narrowed to, or null.
	 * @param _isEmpty Whether the view is known to match nothing.
	 */
	constructor(
		private readonly _store: Store,
		private readonly _graphUris: Set<string>,
		private readonly _subject: rdfjs.Term | null = null,
		private readonly _predicate: rdfjs.Term | null = null,
		private readonly _object: rdfjs.Term | null = null,
		private readonly _isEmpty = false
	) { }

	/**
	 * The number of statements in the view, counted per graph from the store's
	 * indexes and cached until the store changes.
	 */
	get size(): number {
		if (this._isEmpty) {
			return 0;
		}

		if (this._cachedSize === undefined || this._cachedSizeVersion !== this._store.version) {
			let count = 0;

			for (const graphUri of this._graphUris) {
				count += this._store.countQuads(this._subject, this._predicate, this._object, this._store.dataFactory.namedNode(graphUri));
			}

			this._cachedSize = count;
			this._cachedSizeVersion = this._store.version;
		}

		return this._cachedSize;
	}

	/**
	 * Not supported: the view is read-only.
	 */
	add(_quad: rdfjs.Quad): this {
		throw new Error('The workspace graph view is read-only.');
	}

	/**
	 * Not supported: the view is read-only.
	 */
	delete(_quad: rdfjs.Quad): this {
		throw new Error('The workspace graph view is read-only.');
	}

	/**
	 * Indicates whether the view holds a statement, in any graph of the set.
	 * @param quad The statement.
	 * @returns `true` when found.
	 */
	has(quad: rdfjs.Quad): boolean {
		for (const _found of this.match(quad.subject, quad.predicate, quad.object)) {
			return true;
		}

		return false;
	}

	/**
	 * Narrows the view to a pattern; the graph is ignored, the view is a union.
	 * @param subject The subject, or null for any.
	 * @param predicate The predicate, or null for any.
	 * @param object The object, or null for any.
	 * @returns The narrowed view.
	 */
	match(subject?: rdfjs.Term | null, predicate?: rdfjs.Term | null, object?: rdfjs.Term | null, _graph?: rdfjs.Term | null): WorkspaceGraphView {
		const conflicts = this._conflicts(this._subject, subject) || this._conflicts(this._predicate, predicate) || this._conflicts(this._object, object);

		return new WorkspaceGraphView(
			this._store,
			this._graphUris,
			subject ?? this._subject,
			predicate ?? this._predicate,
			object ?? this._object,
			this._isEmpty || conflicts
		);
	}

	/**
	 * Iterates the statements of the view.
	 */
	*[Symbol.iterator](): Iterator<rdfjs.Quad> {
		if (this._isEmpty) {
			return;
		}

		for (const quad of this._store.matchQuads(this._subject, this._predicate, this._object, null)) {
			if (this._graphUris.has(quad.graph.value)) {
				yield quad;
			}
		}
	}

	/**
	 * Indicates whether a narrowing term conflicts with the current one.
	 * @param current The term the view is narrowed to, or null.
	 * @param incoming The term to narrow to, or null.
	 * @returns `true` when both are given and differ.
	 */
	private _conflicts(current: rdfjs.Term | null, incoming: rdfjs.Term | null | undefined): boolean {
		return current !== null && incoming !== null && incoming !== undefined && !current.equals(incoming);
	}
}
