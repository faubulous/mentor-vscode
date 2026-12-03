import { BlankNode, Quad, Term } from '@rdfjs/types';
import { RDF } from '@faubulous/mentor-rdf';
import { RdfSyntax, assignBlankNodeIds } from '@faubulous/mentor-rdf-parsers';
import { ParserFactory } from '@src/languages/parser-factory';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { termToString } from 'rdf-string';
import { EditSynthesizer } from './edit-synthesizer';
import { CollectionItemSpan, ObjectSpan } from './statement-model';
import { StatementValue } from './statement-value';
import { StatementValueWriter } from './statement-value-writer';
import { SynthesisInput } from './synthesis-context';

/**
 * The subject the values of a pasted text are read as the objects of.
 */
const PASTE_SUBJECT = RdfDataFactory.namedNode('urn:mentor:clipboard:subject');

/**
 * The predicate the values of a pasted text are read as the objects of.
 */
const PASTE_PREDICATE = RdfDataFactory.namedNode('urn:mentor:clipboard:predicate');

/**
 * Turns the values of statements into the text the clipboard holds, and pasted text back into
 * values, in the syntax of a document: values are written as Turtle joined by `, `, as an object
 * list writes them, so they can be pasted into a document as they are.
 */
export class ValueClipboard {
	/**
	 * Create the clipboard for a document.
	 * @param _input The document, as an edit reads it.
	 */
	constructor(private readonly _input: SynthesisInput) { }

	/**
	 * Write values as the text the clipboard holds: a value the document writes as it is written,
	 * the nested statements and comments of a blank node included, and any other value as the
	 * document would write it.
	 * @param values The values, in order.
	 * @returns The text.
	 * @throws {EditRejectionError} If a value refers to nothing written in the document.
	 */
	writeValues(values: readonly StatementValue[]): string {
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
	 * Read a pasted text as values: an object list in Turtle, read with the prefixes the document
	 * declares, whose blank nodes written `[ … ]` and lists become new nodes and lists with all
	 * they hold.
	 * @param text The text.
	 * @returns The values, in order, or `undefined` where the text is no object list.
	 */
	readValues(text: string): StatementValue[] | undefined {
		const quads = _readObjectList(text, this._input.namespaces);

		if (!quads) {
			return undefined;
		}

		const reading = new PastedQuads(quads);
		const values = reading.objectsOf(PASTE_SUBJECT, PASTE_PREDICATE.value).map(object => reading.valueOf(object));

		// Statements beside the object list, as `;` or `.` would add, are not values to paste.
		return values.length > 0 && reading.allRead ? values : undefined;
	}
}

/**
 * Read a text as the object list of a statement about the subject of the clipboard.
 * @param text The text.
 * @param namespaces The prefixes the text may use, by their namespace.
 * @returns The quads the text states, or `undefined` where it does not parse.
 */
function _readObjectList(text: string, namespaces: Record<string, string>): Quad[] | undefined {
	const prefixes = Object.entries(namespaces).map(([prefix, namespace]) => `@prefix ${prefix}: <${namespace}> .\n`).join('');
	const document = `${prefixes}<${PASTE_SUBJECT.value}> <${PASTE_PREDICATE.value}> ${text}\n.`;
	const lexer = ParserFactory.getLexer(RdfSyntax.Turtle);

	// The blank nodes of the text are its own, numbered from its tokens rather than those of a file.
	lexer.blankNodeIdGenerator = undefined;

	const lexed = lexer.tokenize(document);

	if (lexed.errors.length > 0) {
		return undefined;
	}

	try {
		const read = ParserFactory.createQuadReader(RdfSyntax.Turtle)?.readStatements(assignBlankNodeIds(lexed.tokens));

		return read && read.errors.length === 0 ? read.quads : undefined;
	} catch {
		return undefined;
	}
}

/**
 * The quads of a pasted text, read into values from the objects of the clipboard's statement on.
 */
class PastedQuads {
	private readonly _bySubject = new Map<string, Quad[]>();

	private readonly _read = new Set<Quad>();

	private readonly _reading = new Set<string>();

	/**
	 * Index the quads.
	 * @param _quads The quads.
	 */
	constructor(private readonly _quads: readonly Quad[]) {
		for (const quad of _quads) {
			const key = termToString(quad.subject);

			this._bySubject.set(key, [...(this._bySubject.get(key) ?? []), quad]);
		}
	}

	/**
	 * Whether every quad was read into a value.
	 */
	get allRead(): boolean {
		return this._read.size === this._quads.length;
	}

	/**
	 * The objects of a subject and predicate, in order.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate.
	 * @returns The objects.
	 */
	objectsOf(subject: Term, predicate: string): Term[] {
		return this._statementsOf(subject).filter(quad => quad.predicate.value === predicate).map(quad => {
			this._read.add(quad);

			return quad.object;
		});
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
