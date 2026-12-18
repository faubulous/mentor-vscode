import { XSD, _XSD } from '@faubulous/mentor-rdf';
import { IToken, RdfToken, unescapeRdfString } from '@faubulous/mentor-rdf-parsers';
import { Diagnostic, DiagnosticSeverity } from 'vscode-languageserver-types';
import { getIriFromToken, getUnquotedLiteralValue } from '@src/utilities';
import { XsdLexicalSpace } from '@src/utilities/xsd-lexical-space';
import { LintingContext, LintingProvider } from '..';

/**
 * The time zone a date or time may end with.
 */
const TIME_ZONE = '[Z|(+|-)hh:mm]';

/**
 * The lexical forms each XSD datatype takes, by the IRI of the datatype, as the warning on a value
 * outside its lexical space describes them.
 */
const EXPECTED_LEXICAL_FORMS: ReadonlyMap<string, string> = new Map([
	[XSD.string, 'XML characters'],
	[XSD.anyURI, 'XML characters'],
	[XSD.normalizedString, 'XML characters without tab, line feed or carriage return'],
	[XSD.token, 'XML characters without tab, line feed, carriage return, leading, trailing or double spaces'],
	[XSD.language, 'a language tag such as en or en-US'],
	[XSD.NMTOKEN, 'one or more XML name characters'],
	[XSD.Name, 'an XML name'],
	[XSD.NCName, 'an XML name without colons'],
	[XSD.boolean, 'true, false, 1 or 0'],
	[XSD.decimal, '[+|-]digits[.digits] without an exponent'],
	[XSD.float, '[+|-]digits[.digits][E[+|-]digits], INF, +INF, -INF or NaN'],
	[XSD.double, '[+|-]digits[.digits][E[+|-]digits], INF, +INF, -INF or NaN'],
	[XSD.integer, '[+|-]digits'],
	[XSD.long, 'an integer from -9223372036854775808 to 9223372036854775807'],
	[XSD.int, 'an integer from -2147483648 to 2147483647'],
	[XSD.short, 'an integer from -32768 to 32767'],
	[XSD.byte, 'an integer from -128 to 127'],
	[XSD.unsignedLong, 'an integer from 0 to 18446744073709551615'],
	[XSD.unsignedInt, 'an integer from 0 to 4294967295'],
	[XSD.unsignedShort, 'an integer from 0 to 65535'],
	[XSD.unsignedByte, 'an integer from 0 to 255'],
	[XSD.positiveInteger, 'an integer above 0'],
	[XSD.nonNegativeInteger, 'an integer of 0 or more'],
	[XSD.negativeInteger, 'an integer below 0'],
	[XSD.nonPositiveInteger, 'an integer of 0 or less'],
	[XSD.dateTime, `[-]YYYY-MM-DDThh:mm:ss[.s]${TIME_ZONE} with a day its month has`],
	[XSD.dateTimeStamp, `[-]YYYY-MM-DDThh:mm:ss[.s](Z|(+|-)hh:mm) with a day its month has`],
	[XSD.date, `[-]YYYY-MM-DD${TIME_ZONE} with a day its month has`],
	[XSD.time, `hh:mm:ss[.s]${TIME_ZONE}`],
	[XSD.gYearMonth, `[-]YYYY-MM${TIME_ZONE}`],
	[XSD.gYear, `[-]YYYY${TIME_ZONE}`],
	[XSD.gMonthDay, `--MM-DD${TIME_ZONE} with a day its month has`],
	[XSD.gDay, `---DD${TIME_ZONE}`],
	[XSD.gMonth, `--MM${TIME_ZONE}`],
	[XSD.duration, '[-]PnYnMnDTnHnMnS with at least one part'],
	[`${_XSD}yearMonthDuration`, '[-]PnYnM with at least one part'],
	[`${_XSD}dayTimeDuration`, '[-]PnDTnHnMnS with at least one part'],
	[XSD.hexBinary, 'pairs of hexadecimal digits'],
	[XSD.base64Binary, 'Base64 characters A-Z, a-z, 0-9, + and / in groups of four, padded with =']
]);

/**
 * Validates XSD-typed literals against the lexical space of their datatype
 * ({@link XsdLexicalSpace.isIllTyped}).
 *
 * Operates on `DoubleCaret` tokens in the token stream and checks the literal before it, with its
 * escape sequences decoded, against the datatype after it.
 */
export class XsdDatatypeValidationLinter implements LintingProvider {
	/**
	 * Check the literal before a `^^` token against the datatype after it.
	 * @param context The linting context of the document.
	 * @param token The token being visited.
	 * @param index The index of the token in the token stream.
	 * @returns A warning when the literal is ill-typed, otherwise no diagnostics.
	 */
	visitToken(context: LintingContext, token: IToken, index: number): Diagnostic[] {
		// A `^^` without a literal before it or a datatype after it is a syntax error the parser reports.
		if (token.tokenType?.name !== RdfToken.DCARET.name || index < 1 || index > context.tokens.length - 2) {
			return [];
		}

		const { positionAt, tokens, prefixes } = context;
		const value = tokens[index - 1];
		const datatype = getIriFromToken(prefixes, tokens[index + 1]);
		const lexicalForm = unescapeRdfString(getUnquotedLiteralValue(value));

		if (!datatype || !XsdLexicalSpace.isIllTyped(datatype, lexicalForm)) {
			return [];
		}

		return [{
			severity: DiagnosticSeverity.Warning,
			message: XsdDatatypeValidationLinter._getMessage(datatype),
			range: {
				start: positionAt(value.startOffset),
				end: positionAt((value.endOffset ?? 0) + 1)
			}
		}];
	}

	/**
	 * Get the warning on a value outside the lexical space of its datatype, such as "The value is
	 * not a valid xsd:boolean: expected true, false, 1 or 0."
	 * @param datatype The IRI of the datatype.
	 * @returns The message.
	 */
	private static _getMessage(datatype: string): string {
		const name = datatype.replace(_XSD, 'xsd:');
		const expected = EXPECTED_LEXICAL_FORMS.get(datatype);

		return expected ? `The value is not a valid ${name}: expected ${expected}.` : `The value is not a valid ${name}.`;
	}
}
