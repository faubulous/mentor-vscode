import { IToken, RdfToken } from '@faubulous/mentor-rdf-parsers';
import { Diagnostic, DiagnosticSeverity } from 'vscode-languageserver-types';
import { getIriFromToken, getUnquotedLiteralValue } from '@src/utilities';
import { LiteralDatatypes } from '@src/utilities/literal-datatypes';
import { LintingContext, LintingProvider } from '..';

/**
 * The tokens of the string literals a datatype can follow.
 */
const STRING_LITERAL_TOKENS: ReadonlySet<string> = new Set([
	RdfToken.STRING_LITERAL_QUOTE.name,
	RdfToken.STRING_LITERAL_SINGLE_QUOTE.name,
	RdfToken.STRING_LITERAL_LONG_QUOTE.name,
	RdfToken.STRING_LITERAL_LONG_SINGLE_QUOTE.name
]);

/**
 * Validates XSD-typed literals against the lexical space and value range of their datatype, with
 * the checks the form editor and SHACL validation use ({@link LiteralDatatypes.fits}).
 *
 * Operates on `DoubleCaret` tokens in the token stream and checks the string literal before it
 * against the datatype after it.
 */
export class XsdDatatypeValidationLinter implements LintingProvider {
	visitToken(context: LintingContext, token: IToken, index: number): Diagnostic[] {
		// A `^^` without a literal before it or a datatype after it is a syntax error the parser reports.
		if (token.tokenType?.name !== RdfToken.DCARET.name || index < 1 || index > context.tokens.length - 2) {
			return [];
		}

		const { positionAt, tokens, prefixes } = context;
		const value = tokens[index - 1];
		const datatype = getIriFromToken(prefixes, tokens[index + 1]);

		if (!datatype || !STRING_LITERAL_TOKENS.has(value.tokenType?.name) || LiteralDatatypes.fits(datatype, getUnquotedLiteralValue(value))) {
			return [];
		}

		return [{
			severity: DiagnosticSeverity.Warning,
			message: _messageOf(datatype, getUnquotedLiteralValue(value)),
			range: {
				start: positionAt(value.startOffset),
				end: positionAt((value.endOffset ?? 0) + 1)
			}
		}];
	}
}

/**
 * The warning on a value that does not fit its XSD datatype, such as "The value is not a valid
 * xsd:boolean: expected true, false, 1 or 0." or "The value is not a valid xsd:date: there is no
 * month 13."
 * @param datatype The IRI of the datatype.
 * @param text The text of the value.
 * @returns The message.
 */
function _messageOf(datatype: string, text: string): string {
	const name = `xsd:${datatype.slice(datatype.lastIndexOf('#') + 1)}`;
	const problem = LiteralDatatypes.problemOf(datatype, text);

	return problem ? `The value is not a valid ${name}: ${problem}.` : `The value is not a valid ${name}.`;
}
