import { BlankNode, NamedNode } from '@rdfjs/types';
import { EditSynthesizer } from './edit-synthesizer';
import { ObjectListQuads } from './object-list-quads';
import { PastedStatementReader } from './pasted-statement-reader';
import { StatementLocator } from './statement-locator';
import { StatementValue } from './statement-value';
import { StatementValueSerializer } from './statement-value-serializer';
import { SynthesisInput } from './synthesis-context';
import { ValueOperations } from './operations/value-operations';

/**
 * A property read from pasted text: a predicate with its values.
 */
export interface PastedProperty {
	/**
	 * The IRI of the predicate.
	 */
	predicate: string;

	/**
	 * The values, in order.
	 */
	values: StatementValue[];
}

/**
 * Writes the resources and statements of a document as Turtle, as the form editor copies a card or
 * a row, and reads the statements of pasted Turtle back as properties, in the terms of the document.
 */
export class StatementTextSerializer {
	/**
	 * Create the serializer for a document.
	 * @param _input The document, as an edit reads it.
	 */
	constructor(private readonly _input: SynthesisInput) { }

	/**
	 * The text of a resource described at the top level of the document: each block of statements
	 * about it as it is written, with the comments directly above it, the blocks a blank line apart.
	 * @param subject The resource.
	 * @returns The text, or `undefined` where the document describes the resource at no top level.
	 */
	serializeResource(subject: NamedNode | BlankNode): string | undefined {
		const context = new EditSynthesizer(this._input).createContext();
		const blocks = (context.model.blocksBySubject.get(StatementLocator.subjectKey(subject)) ?? []).filter(block => !block.nested);

		if (blocks.length === 0) {
			return undefined;
		}

		const values = new ValueOperations(context);
		const eol = context.style.eol;

		return blocks.map(block => {
			const range = values.blockRange(block);

			return context.model.text.slice(range.start, range.end);
		}).join(`${eol}${eol}`);
	}

	/**
	 * The text of the statements of a property: the subject, the predicate and its values as one
	 * statement. A blank node subject is written `[]`, as it has no name outside the document.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate.
	 * @param values The values, in order.
	 * @returns The text.
	 * @throws {EditRejectionError} If a value refers to nothing written in the document.
	 */
	serializeStatement(subject: NamedNode | BlankNode, predicate: string, values: readonly StatementValue[]): string {
		const { writer } = new EditSynthesizer(this._input).createContext();
		const subjectText = subject.termType === 'BlankNode' ? '[]' : writer.writeSubject(subject);

		return `${subjectText} ${writer.writePredicate(predicate)} ${new StatementValueSerializer(this._input).serialize(values)} .`;
	}

	/**
	 * Read pasted Turtle as the properties of the first resource it describes, with the prefixes
	 * the document declares, its blank nodes and lists as new nodes and lists with all they hold.
	 * @param text The text.
	 * @returns The properties, or `undefined` where the text describes no resource.
	 */
	deserializeProperties(text: string): PastedProperty[] | undefined {
		const quads = new PastedStatementReader(this._input.namespaces).read(text);

		if (!quads) {
			return undefined;
		}

		const statements = new ObjectListQuads(quads);
		const subject = statements.rootSubjects()[0];

		return subject ? statements.propertiesOf(subject) : undefined;
	}
}
