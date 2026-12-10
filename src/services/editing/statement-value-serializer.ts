import { TurtleObjectListReader } from '@faubulous/mentor-rdf-parsers';
import { EditSynthesizer } from './edit-synthesizer';
import { ObjectListQuads } from './object-list-quads';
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
