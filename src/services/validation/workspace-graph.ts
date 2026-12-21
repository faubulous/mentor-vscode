import type * as rdfjs from '@rdfjs/types';
import { DatasetView, IndexedGraph, Store } from '@faubulous/mentor-rdf';

/**
 * The statements a document is validated against: the asserted statements of the workspace graph
 * and of the document's own graphs. The validators kept for each document read it for collisions
 * and super classes, so it follows the graphs of the validation in progress. A lookup in many graphs
 * is one lookup across all of them.
 */
export class WorkspaceGraph implements IndexedGraph {
	/**
	 * The view of the graphs of the validation in progress.
	 */
	private _view: DatasetView;

	/**
	 * @param _store The store.
	 */
	constructor(private readonly _store: Store) {
		this._view = new DatasetView(_store, { graphUris: [], includeInferred: false });
	}

	/**
	 * Scopes the statements to the workspace graph and the graphs of a document.
	 * @param workspaceGraphs The URIs of the graphs of the workspace graph.
	 * @param documentGraphs The URIs of the graphs of the document.
	 */
	scopeTo(workspaceGraphs: Iterable<string>, documentGraphs: readonly string[]): void {
		this._view = new DatasetView(this._store, { graphUris: [...workspaceGraphs, ...documentGraphs], includeInferred: false });
	}

	getObjects(subject: rdfjs.Term, predicate: string): readonly rdfjs.Term[] {
		return this._view.getObjects(subject, predicate);
	}

	getSubjects(predicate: string, object: rdfjs.Term): readonly rdfjs.Term[] {
		return this._view.getSubjects(predicate, object);
	}

	getTypes(subject: rdfjs.Term): string[] {
		return this._view.getTypes(subject);
	}

	hasSubject(subject: rdfjs.Term): boolean {
		return this._view.hasSubject(subject);
	}

	getAllSubjects(): Iterable<rdfjs.Term> {
		return this._view.getAllSubjects();
	}
}
