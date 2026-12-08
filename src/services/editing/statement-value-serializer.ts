import { BlankNode, Quad, Term } from '@rdfjs/types';
import { RDF } from '@faubulous/mentor-rdf';
import { TurtleObjectListReader } from '@faubulous/mentor-rdf-parsers';
import { termToString } from 'rdf-string';
import { EditSynthesizer } from './edit-synthesizer';
import { CollectionItemSpan, ObjectSpan } from './statement-model';
import { StatementValue } from './statement-value';
import { StatementValueWriter } from './statement-value-writer';
import { SynthesisInput } from './synthesis-context';

/**
 * Serializes the values of statements as an object list in Turtle, joined by `, `, and deserializes
 * such a text back into values, in the terms of a document, so values copied from one place can be
 * pasted into a document as they are. It holds no text itself: the clipboard of the form editor
 * uses it to write what it copies and to read what is pasted.
 */
export class StatementValueSerializer {
	/**
	 * Create the serializer for a document.
	 * @param _input The document, as an edit reads it.
	 */
	constructor(private readonly _input: SynthesisInput) { }

	/**
	 * Serialize values as an object list: a value the document writes as it is written,
	 * the nested statements and comments of a blank node included, and any other value as the
	 * document would write it.
	 * @param values The values, in order.
	 * @returns The text.
	 * @throws {EditRejectionError} If a value refers to nothing written in the document.
	 */
	serialize(values: readonly StatementValue[]): string {
		const context = new EditSynthesizer(this._input).createContext();
		const items = new Map<number, CollectionItemSpan>();
		const written = new Map<number, CollectionItemSpan | ObjectSpan>();

		for (const collection of context.model.collections.values()) {
			for (const item of collection) {
				items.set(item.start, item);
				written.set(item.start, item);
			}
		}

		for (const block of context.model.blocks) {
			for (const object of block.groups.flatMap(group => group.objects)) {
				written.set(object.start, object);
			}
		}

		const writer = new StatementValueWriter(context, items, written);

		return values.map(value => writer.write(value)).join(', ');
	}

	/**
	 * Deserialize a text into values: an object list in Turtle, read with the prefixes the document
	 * declares, whose blank nodes written `[ … ]` and lists become new nodes and lists with all
	 * they hold.
	 * @param text The text.
	 * @returns The values, in order, or `undefined` where the text is no object list.
	 */
	deserialize(text: string): StatementValue[] | undefined {
		const read = new TurtleObjectListReader().read(text, this._input.namespaces);

		if (!read) {
			return undefined;
		}

		const quads = new ObjectListQuads(read.quads);

		return read.objects.map(object => quads.valueOf(object));
	}
}

/**
 * The statements about the blank nodes of a deserialized object list, read into values.
 */
class ObjectListQuads {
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
		const predicates = Array.from(new Set(this._statementsOf(node).map(quad => quad.predicate.value)));

		return {
			kind: 'node',
			statements: predicates.map(predicate => ({ predicate, values: this.objectsOf(node, predicate).map(object => this.valueOf(object)) }))
		};
	}
}
