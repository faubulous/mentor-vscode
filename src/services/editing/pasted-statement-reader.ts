import { Quad } from '@rdfjs/types';
import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { DocumentReader } from './document-reader';

/**
 * Reads pasted text as Turtle statements, with the prefixes a document declares, as the form editor
 * copies resources and statements as Turtle without the prefixes they use.
 */
export class PastedStatementReader {
	/**
	 * Create the reader for a document.
	 * @param _namespaces The namespaces the document declares, by their prefixes.
	 */
	constructor(private readonly _namespaces: Readonly<Record<string, string>>) { }

	/**
	 * Read pasted text as statements.
	 * @param text The text.
	 * @returns The statements, or `undefined` where the text is no Turtle or states nothing.
	 */
	read(text: string): Quad[] | undefined {
		const declarations = Object.entries(this._namespaces).map(([prefix, iri]) => `@prefix ${prefix}: <${iri}> .\n`).join('');
		const read = new DocumentReader(RdfSyntax.Turtle).read(`${declarations}${text}`);

		if (!read.ok || read.quadContexts.length === 0) {
			return undefined;
		}

		return read.quadContexts;
	}
}
