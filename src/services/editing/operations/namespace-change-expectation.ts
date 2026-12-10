import { Literal, Quad_Graph, Term } from '@rdfjs/types';
import { IToken, QuadContext, RdfToken } from '@faubulous/mentor-rdf-parsers';
import { getIriFromPrefixedName } from '@src/utilities/prefixed-name';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { isTokenOfType, nextNonCommentTokenIndex } from '@src/utilities/tokens';
import { ExpectedStatementChange } from '../edit-plan';
import { getTokenPrefix } from './prefix-declaration-reader';

/**
 * Tells which statements change when the declaration of a prefix names another namespace: those
 * with a term written as a prefixed name with the prefix, as the subject, predicate, object, graph
 * or datatype of a literal. A term counts as written with the prefix only where its token resolves
 * to it, so a statement the reader makes up from a token, such as the `rdf:first` of a list item,
 * keeps its terms.
 */
export class NamespaceChangeExpectation {
	/**
	 * The index of each token by its offset, to find the datatype written after a literal.
	 */
	private readonly _tokenIndex: Map<number, number>;

	/**
	 * Create the expectation of one change.
	 * @param _tokens The tokens of the document.
	 * @param _prefix The prefix whose declaration changes.
	 * @param _namespace The namespace the prefix is declared for.
	 * @param _newNamespace The namespace it is to be declared for.
	 */
	constructor(
		private readonly _tokens: readonly IToken[],
		private readonly _prefix: string,
		private readonly _namespace: string,
		private readonly _newNamespace: string
	) {
		this._tokenIndex = new Map(_tokens.map((token, index) => [token.startOffset, index]));
	}

	/**
	 * The changes of the statements: each one written with the prefix goes, and the one with the
	 * terms of the new namespace is written.
	 * @param quadContexts The statements of the document.
	 * @returns The expected changes.
	 */
	changesOf(quadContexts: readonly QuadContext[]): ExpectedStatementChange[] {
		const changes: ExpectedStatementChange[] = [];

		for (const quad of quadContexts) {
			const subject = this._rewrite(quad.subject, quad.subjectToken);
			const predicate = this._rewrite(quad.predicate, quad.predicateToken);
			const object = this._rewriteObject(quad);
			const graph = (quad.graphToken ? this._rewrite(quad.graph, quad.graphToken) : quad.graph) as Quad_Graph;

			if (subject === quad.subject && predicate === quad.predicate && object === quad.object && graph === quad.graph) {
				continue;
			}

			changes.push({ subject: quad.subject, predicate: quad.predicate.value, object: quad.object, graph: quad.graph, delta: -1 });
			changes.push({ subject, predicate: predicate.value, object, graph, delta: 1 });
		}

		return changes;
	}

	/**
	 * The object of a statement with the new namespace: an IRI written with the prefix, or a literal
	 * whose datatype is.
	 * @param quad The statement.
	 * @returns The object, the same term where it does not change.
	 */
	private _rewriteObject(quad: QuadContext): Term {
		if (quad.object.termType !== 'Literal') {
			return this._rewrite(quad.object, quad.objectToken);
		}

		const datatypeToken = this._datatypeTokenAfter(quad.objectToken);

		if (!datatypeToken) {
			return quad.object;
		}

		const literal: Literal = quad.object;
		const datatype = this._rewrite(literal.datatype, datatypeToken);

		return datatype === literal.datatype ? literal : RdfDataFactory.literal(literal.value, RdfDataFactory.namedNode(datatype.value));
	}

	/**
	 * Find the token of the datatype written after a literal.
	 * @param literalToken The token of the literal.
	 * @returns The token, or `undefined` where the literal has no datatype written.
	 */
	private _datatypeTokenAfter(literalToken: IToken): IToken | undefined {
		const index = this._tokenIndex.get(literalToken.startOffset);
		const caretIndex = index === undefined ? -1 : nextNonCommentTokenIndex(this._tokens, index);

		if (caretIndex < 0 || !isTokenOfType(this._tokens[caretIndex], RdfToken.DCARET.name)) {
			return undefined;
		}

		const datatypeIndex = nextNonCommentTokenIndex(this._tokens, caretIndex);

		return datatypeIndex < 0 ? undefined : this._tokens[datatypeIndex];
	}

	/**
	 * A term with the new namespace, where its token is a prefixed name with the prefix that
	 * resolves to it.
	 * @param term The term.
	 * @param token The token the term was read from.
	 * @returns The term with the new namespace, or the same term.
	 */
	private _rewrite(term: Term, token: IToken): Term {
		if (term.termType !== 'NamedNode' || !isTokenOfType(token, RdfToken.PNAME_LN.name, RdfToken.PNAME_NS.name) || getTokenPrefix(token) !== this._prefix) {
			return term;
		}

		if (getIriFromPrefixedName({ [this._prefix]: this._namespace }, token.image) !== term.value) {
			return term;
		}

		return RdfDataFactory.namedNode(getIriFromPrefixedName({ [this._prefix]: this._newNamespace }, token.image)!);
	}
}
