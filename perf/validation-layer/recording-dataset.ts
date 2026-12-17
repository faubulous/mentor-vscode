import * as rdfjs from '@rdfjs/types';
import { TermKey } from './term-key';

/**
 * A read-only view of the data graph that records every statement pattern an
 * engine reads while a recorder is set, including patterns that match nothing.
 * Iterating the whole view records the all-wildcard pattern. Asking the size of
 * the whole view records {@link RecordingDataset.EMPTINESS}: shacl-engine asks
 * it before every shape to skip an empty data graph, so the read depends only
 * on whether the graph is empty, which no statement pattern of a typical edit
 * changes (a layer validates everything again when the graph becomes empty or
 * non-empty).
 */
export class RecordingDataset implements rdfjs.DatasetCore {
	/**
	 * The key recorded for asking the size of the whole data graph.
	 */
	static readonly EMPTINESS = '#emptiness';

	/**
	 * The number of size reads of the whole data graph.
	 */
	sizeReadCount = 0;

	/**
	 * The pattern keys of the current (shape, focus node) pair, or undefined to
	 * read without recording.
	 */
	recorder: Set<string> | undefined;

	/**
	 * The number of `match` calls on returned views, which bypass the recorder;
	 * counted only when the view wraps its results.
	 */
	nestedMatchCount = 0;

	/**
	 * Creates a recording view.
	 * @param _inner The data graph.
	 * @param _wrapResults Whether to wrap the views `match` returns to count reads that bypass the recorder (a probe).
	 */
	constructor(private readonly _inner: rdfjs.DatasetCore, private readonly _wrapResults = false) { }

	/**
	 * The number of statements of the data graph; records an emptiness check.
	 */
	get size(): number {
		this.sizeReadCount++;
		this.recorder?.add(RecordingDataset.EMPTINESS);

		return this._inner.size;
	}

	/**
	 * Not supported: the view is read-only.
	 */
	add(_quad: rdfjs.Quad): this {
		throw new Error('The recording dataset is read-only.');
	}

	/**
	 * Not supported: the view is read-only.
	 */
	delete(_quad: rdfjs.Quad): this {
		throw new Error('The recording dataset is read-only.');
	}

	/**
	 * Indicates whether the data graph holds a statement; records the statement as a pattern.
	 * @param quad The statement.
	 * @returns `true` when found.
	 */
	has(quad: rdfjs.Quad): boolean {
		this.recorder?.add(TermKey.ofPattern(quad.subject, quad.predicate, quad.object));

		return this._inner.has(quad);
	}

	/**
	 * Matches a pattern in the data graph and records it.
	 * @param subject The subject, or null for any.
	 * @param predicate The predicate, or null for any.
	 * @param object The object, or null for any.
	 * @param graph The graph; ignored by the workspace graph.
	 * @returns The matching statements.
	 */
	match(subject?: rdfjs.Term | null, predicate?: rdfjs.Term | null, object?: rdfjs.Term | null, graph?: rdfjs.Term | null): rdfjs.DatasetCore {
		this.recorder?.add(TermKey.ofPattern(subject ?? null, predicate ?? null, object ?? null));

		const result = this._inner.match(subject, predicate, object, graph);

		return this._wrapResults ? this._wrap(result) : result;
	}

	/**
	 * Iterates the whole data graph; records the all-wildcard pattern.
	 */
	[Symbol.iterator](): Iterator<rdfjs.Quad> {
		this.recorder?.add(TermKey.ofPattern(null, null, null));

		return this._inner[Symbol.iterator]();
	}

	/**
	 * Wraps a result so that `match` calls on it are counted.
	 * @param result The result of a match.
	 * @returns The wrapped result.
	 */
	private _wrap(result: rdfjs.DatasetCore): rdfjs.DatasetCore {
		return new Proxy(result, {
			get: (target, property, receiver) => {
				if (property === 'match') {
					this.nestedMatchCount++;
				}

				const value = Reflect.get(target, property, receiver);

				return typeof value === 'function' ? value.bind(target) : value;
			}
		});
	}
}
