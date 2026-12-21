import type * as rdfjs from '@rdfjs/types';
import { IndexedGraph } from '@faubulous/mentor-rdf';

/**
 * The statements of a document in which some properties of one resource have no values, so that
 * a minter generates them anew: the values a fix replaces are left out.
 */
export class ClearedValuesGraph implements IndexedGraph {
	/**
	 * Creates the view of a graph without the values of some properties of a resource.
	 * @param _graph The statements of the document.
	 * @param _resource The resource.
	 * @param _predicates The IRIs of the properties whose values are left out.
	 */
	constructor(
		private readonly _graph: IndexedGraph,
		private readonly _resource: rdfjs.Term,
		private readonly _predicates: ReadonlySet<string>
	) { }

	/**
	 * Gives the objects of the statements with a subject and a predicate; none for a property
	 * of the resource whose values are left out.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate.
	 * @returns The objects.
	 */
	getObjects(subject: rdfjs.Term, predicate: string): readonly rdfjs.Term[] {
		return this._predicates.has(predicate) && subject.equals(this._resource) ? [] : this._graph.getObjects(subject, predicate);
	}

	/**
	 * Gives the subjects of the statements with a predicate and an object, without the resource
	 * for a property whose values are left out.
	 * @param predicate The IRI of the predicate.
	 * @param object The object.
	 * @returns The subjects.
	 */
	getSubjects(predicate: string, object: rdfjs.Term): readonly rdfjs.Term[] {
		const subjects = this._graph.getSubjects(predicate, object);

		return this._predicates.has(predicate) ? subjects.filter(subject => !subject.equals(this._resource)) : subjects;
	}

	/**
	 * Gives the IRIs of the types a subject is stated to have.
	 * @param subject The subject.
	 * @returns The IRIs of its types.
	 */
	getTypes(subject: rdfjs.Term): string[] {
		return this._graph.getTypes(subject);
	}

	/**
	 * Indicates whether a term is the subject of any statement.
	 * @param subject The term.
	 * @returns `true` when the graph holds a statement about it.
	 */
	hasSubject(subject: rdfjs.Term): boolean {
		return this._graph.hasSubject(subject);
	}

	/**
	 * Gives the subjects of all statements.
	 * @returns The subjects, each once.
	 */
	getAllSubjects(): Iterable<rdfjs.Term> {
		return this._graph.getAllSubjects();
	}
}
