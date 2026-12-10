import { IToken, RdfToken, isUpperCaseToken } from '@faubulous/mentor-rdf-parsers';
import { PrefixDeclarationKeyword } from '@src/utilities/prefixed-name';
import { isTokenOfType, nextNonCommentTokenIndex, tokenEnd } from '@src/utilities/tokens';

/**
 * A prefix declaration written in the document.
 */
export interface WrittenDeclaration {
	/**
	 * The declared prefix, without the colon.
	 */
	prefix: string;

	/**
	 * The keyword the declaration starts with, in the case it is written in.
	 */
	keyword: PrefixDeclarationKeyword;

	/**
	 * The offset the declaration starts at.
	 */
	start: number;

	/**
	 * The offset the declaration ends at, exclusive.
	 */
	end: number;

	/**
	 * The token of the namespace IRI.
	 */
	iriToken: IToken;
}

/**
 * Reads the prefix declarations of a document and the prefixed names written with them from its
 * tokens.
 */
export class PrefixDeclarationReader {
	/**
	 * Create a reader of a document.
	 * @param _tokens The tokens of the document, including comment tokens.
	 */
	constructor(private readonly _tokens: readonly IToken[]) { }

	/**
	 * Read the prefix declarations written in the document.
	 * @returns The declarations, in the order written.
	 */
	readDeclarations(): WrittenDeclaration[] {
		const declarations: WrittenDeclaration[] = [];

		this._tokens.forEach((token, index) => {
			const declaration = this._readDeclaration(token, index);

			if (declaration) {
				declarations.push(declaration);
			}
		});

		return declarations;
	}

	/**
	 * Read the prefixed names written with a prefix, those of its declarations included.
	 * @param prefix The prefix, without the colon.
	 * @returns The tokens of the names, in the order written.
	 */
	readPrefixedNames(prefix: string): IToken[] {
		return this._tokens.filter(token => isTokenOfType(token, RdfToken.PNAME_NS.name, RdfToken.PNAME_LN.name) && getTokenPrefix(token) === prefix);
	}

	/**
	 * Read the prefix declaration a token starts.
	 * @param token The token.
	 * @param index The index of the token.
	 * @returns The declaration, or `undefined` when the token starts none.
	 */
	private _readDeclaration(token: IToken, index: number): WrittenDeclaration | undefined {
		const tokens = this._tokens;
		const turtleForm = token.tokenType.name === RdfToken.TTL_PREFIX.name;

		if (!turtleForm && token.tokenType.name !== RdfToken.PREFIX.name) {
			return undefined;
		}

		const nameIndex = nextNonCommentTokenIndex(tokens, index);
		const iriIndex = nameIndex < 0 ? -1 : nextNonCommentTokenIndex(tokens, nameIndex);
		const endIndex = turtleForm && iriIndex >= 0 ? nextNonCommentTokenIndex(tokens, iriIndex) : iriIndex;

		if (endIndex < 0 || tokens[nameIndex].tokenType.name !== RdfToken.PNAME_NS.name) {
			return undefined;
		}

		const keyword: PrefixDeclarationKeyword = turtleForm ? '@prefix' : isUpperCaseToken(token) ? 'PREFIX' : 'prefix';

		return { prefix: getTokenPrefix(tokens[nameIndex]), keyword, start: token.startOffset, end: tokenEnd(tokens[endIndex]), iriToken: tokens[iriIndex] };
	}
}

/**
 * Get the prefix a prefixed name is written with: its text up to the first colon.
 * @param token The token of the prefixed name.
 * @returns The prefix, without the colon.
 */
export function getTokenPrefix(token: IToken): string {
	return token.image.slice(0, token.image.indexOf(':'));
}
