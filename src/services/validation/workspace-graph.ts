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
	 * Creates the workspace graph over a store; it reads no graph until it is scoped.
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

	/**
	 * Gives the objects of the statements with a subject and a predicate in the scoped graphs.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate.
	 * @returns The objects.
	 */
	getObjects(subject: rdfjs.Term, predicate: string): readonly rdfjs.Term[] {
		return this._view.getObjects(subject, predicate);
	}

	/**
	 * Gives the subjects of the statements with a predicate and an object in the scoped graphs.
	 * @param predicate The IRI of the predicate.
	 * @param object The object.
	 * @returns The subjects.
	 */
	getSubjects(predicate: string, object: rdfjs.Term): readonly rdfjs.Term[] {
		return this._view.getSubjects(predicate, object);
	}

	/**
	 * Gives the IRIs of the types a subject is stated to have in the scoped graphs.
	 * @param subject The subject.
	 * @returns The IRIs of its `rdf:type` objects that are named nodes.
	 */
	getTypes(subject: rdfjs.Term): string[] {
		return this._view.getTypes(subject);
	}

	/**
	 * Indicates whether a term is the subject of a statement in the scoped graphs.
	 * @param subject The term.
	 * @returns `true` when one of the graphs holds a statement about it.
	 */
	hasSubject(subject: rdfjs.Term): boolean {
		return this._view.hasSubject(subject);
	}

	/**
	 * Gives the subjects of all statements in the scoped graphs.
	 * @returns The subjects, each once.
	 */
	getAllSubjects(): Iterable<rdfjs.Term> {
		return this._view.getAllSubjects();
	}
}
