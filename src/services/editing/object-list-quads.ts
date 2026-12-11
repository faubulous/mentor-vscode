import { BlankNode, Quad, Term } from '@rdfjs/types';
import { RDF } from '@faubulous/mentor-rdf';
import { termToString } from 'rdf-string';
import { StatementValue } from './statement-value';

/**
 * The statements of pasted Turtle, which give the blank nodes and lists among their objects as
 * values with all they hold.
 */
export class ObjectListQuads {
	private readonly _bySubject = new Map<string, Quad[]>();

	private readonly _reading = new Set<string>();

	/**
	 * Index the quads.
	 * @param quads The quads.
	 */
	constructor(quads: readonly Quad[]) {
		for (const quad of quads) {
			const key = termToString(quad.subject);

			this._bySubject.set(key, [...(this._bySubject.get(key) ?? []), quad]);
		}
	}

	/**
	 * The objects of a subject and predicate, in order.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate.
	 * @returns The objects.
	 */
	objectsOf(subject: Term, predicate: string): Term[] {
		return this._statementsOf(subject).filter(quad => quad.predicate.value === predicate).map(quad => quad.object);
	}

	/**
	 * Read an object as a value: a blank node with items as a list, any other blank node as a node
	 * with its statements, and any other term as itself. A labelled blank node met again inside
	 * itself stays a term, as its statements are being read already.
	 * @param object The object.
	 * @returns The value.
	 */
	valueOf(object: Term): StatementValue {
		const key = termToString(object);

		if (object.termType === 'BlankNode' && !this._reading.has(key)) {
			this._reading.add(key);

			try {
				return this._isList(object) ? { kind: 'list', items: this._itemsOf(object) } : this._nodeOf(object);
			} finally {
				this._reading.delete(key);
			}
		}

		if (object.termType === 'NamedNode' && object.value === RDF.nil) {
			return { kind: 'list', items: [] };
		}

		return { kind: 'term', term: object as Extract<StatementValue, { kind: 'term' }>['term'] };
	}

	/**
	 * The quads about a subject.
	 * @param subject The subject.
	 * @returns The quads, in order.
	 */
	private _statementsOf(subject: Term): Quad[] {
		return this._bySubject.get(termToString(subject)) ?? [];
	}

	/**
	 * Indicate whether a blank node is the head of a list.
	 * @param node The node.
	 * @returns `true` for the head of a list.
	 */
	private _isList(node: BlankNode): boolean {
		return this._statementsOf(node).some(quad => quad.predicate.value === RDF.first);
	}

	/**
	 * The items of a list, in order.
	 * @param head The head of the list.
	 * @returns The items.
	 */
	private _itemsOf(head: BlankNode): StatementValue[] {
		const items: StatementValue[] = [];
		const visited = new Set<string>();
		let node: Term | undefined = head;

		while (node?.termType === 'BlankNode' && !visited.has(termToString(node))) {
			visited.add(termToString(node));
			items.push(...this.objectsOf(node, RDF.first).map(item => this.valueOf(item)));
			node = this.objectsOf(node, RDF.rest)[0];
		}

		return items;
	}

	/**
	 * A blank node as a node with its statements, grouped by their predicate in the order they are
	 * first written.
	 * @param node The node.
	 * @returns The value.
	 */
	private _nodeOf(node: BlankNode): StatementValue {
		return { kind: 'node', statements: this.propertiesOf(node) };
	}

	/**
	 * The properties of a subject, each predicate with its objects read as values, in the order the
	 * statements come.
	 * @param subject The subject.
	 * @returns The properties.
	 */
	propertiesOf(subject: Term): { predicate: string; values: StatementValue[] }[] {
		const predicates = Array.from(new Set(this._statementsOf(subject).map(quad => quad.predicate.value)));

		return predicates.map(predicate => ({ predicate, values: this.objectsOf(subject, predicate).map(object => this.valueOf(object)) }));
	}

	/**
	 * The subjects no statement has as its object, in the order the statements come: those the text
	 * describes, not the blank nodes and lists written inside them.
	 * @returns The subjects.
	 */
	rootSubjects(): Term[] {
		const objects = new Set(Array.from(this._bySubject.values()).flat().map(quad => termToString(quad.object)));

		return Array.from(this._bySubject.values()).map(quads => quads[0].subject).filter(subject => !objects.has(termToString(subject)));
	}
}
