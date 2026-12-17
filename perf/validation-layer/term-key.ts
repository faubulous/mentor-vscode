import * as rdfjs from '@rdfjs/types';

/**
 * Builds string keys of terms and statement patterns, used to identify focus
 * nodes, (shape, focus node) pairs and the patterns an engine reads.
 */
export class TermKey {
	/**
	 * The separator between the positions of a pattern key.
	 */
	static readonly SEPARATOR = '\u0001';

	/**
	 * Returns the key of a term: the IRI of a named node, `_:` and the label of a
	 * blank node, and the lexical form, language and datatype of a literal.
	 * @param term The term.
	 * @returns The key.
	 */
	static of(term: rdfjs.Term): string {
		switch (term.termType) {
			case 'NamedNode': {
				return term.value;
			}
			case 'BlankNode': {
				return `_:${term.value}`;
			}
			case 'Literal': {
				return `"${term.value}"@${term.language}^^${term.datatype.value}`;
			}
			default: {
				return `${term.termType}:${term.value}`;
			}
		}
	}

	/**
	 * Returns the key of a statement pattern; an empty position is a wildcard.
	 * @param subject The subject, or null for any.
	 * @param predicate The predicate, or null for any.
	 * @param object The object, or null for any.
	 * @returns The key.
	 */
	static ofPattern(subject: rdfjs.Term | null, predicate: rdfjs.Term | null, object: rdfjs.Term | null): string {
		const subjectKey = subject ? TermKey.of(subject) : '';
		const predicateKey = predicate ? predicate.value : '';
		const objectKey = object ? TermKey.of(object) : '';

		return subjectKey + TermKey.SEPARATOR + predicateKey + TermKey.SEPARATOR + objectKey;
	}

	/**
	 * Returns the keys of every pattern a statement matches: each position either
	 * bound to the statement's term or a wildcard, eight patterns in all.
	 * @param quad The statement.
	 * @returns The pattern keys.
	 */
	static ofMatchingPatterns(quad: rdfjs.Quad): string[] {
		const subjectKeys = [TermKey.of(quad.subject), ''];
		const predicateKeys = [quad.predicate.value, ''];
		const objectKeys = [TermKey.of(quad.object), ''];
		const keys: string[] = [];

		for (const subjectKey of subjectKeys) {
			for (const predicateKey of predicateKeys) {
				for (const objectKey of objectKeys) {
					keys.push(subjectKey + TermKey.SEPARATOR + predicateKey + TermKey.SEPARATOR + objectKey);
				}
			}
		}

		return keys;
	}
}
