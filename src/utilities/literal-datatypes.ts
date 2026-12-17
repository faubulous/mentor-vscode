import { XSD } from '@faubulous/mentor-rdf/ontologies';
import { Literal, Term } from '@rdfjs/types';
import { XsdValidation } from 'rdf-validation';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

/**
 * The XSD datatypes whose values are numbers.
 */
const NUMERIC: ReadonlySet<string> = new Set([XSD.integer, XSD.decimal, XSD.double, XSD.float]);

/**
 * The year, month and day a date or a date and time starts with.
 */
const DATE_START = /^-?(\d{4,})-(\d{2})-(\d{2})/;

/**
 * The datatypes whose text starts with a date.
 */
const DATED: ReadonlySet<string> = new Set([XSD.date, XSD.dateTime]);

/**
 * The time zone a date or time may end with.
 */
const TIME_ZONE = '[Z|(+|-)hh:mm]';

/**
 * The text the XSD datatypes take, by their IRIs, which the message on a value that does not fit
 * names; a datatype without one is told about without it.
 */
const EXPECTED_TEXTS: ReadonlyMap<string, string> = new Map([
	[XSD.anyURI, 'a URI without white space'],
	[XSD.base64Binary, 'Base64 characters A-Z, a-z, 0-9, + and /, padded with ='],
	[XSD.boolean, 'true, false, 1 or 0'],
	[XSD.byte, 'an integer from -128 to 127'],
	[XSD.date, `[-]YYYY-MM-DD${TIME_ZONE} with a day its month has`],
	[XSD.dateTime, `[-]YYYY-MM-DDThh:mm:ss[.s]${TIME_ZONE} with a day its month has`],
	[XSD.decimal, '[+|-]digits[.digits]'],
	[XSD.double, '[+|-]digits[.digits][E[+|-]digits], INF, -INF or NaN'],
	[XSD.duration, '[-]PnYnMnDTnHnMnS'],
	[XSD.float, '[+|-]digits[.digits][E[+|-]digits], INF, -INF or NaN'],
	[XSD.gDay, `---DD${TIME_ZONE}`],
	[XSD.gMonth, `--MM${TIME_ZONE}`],
	[XSD.gMonthDay, `--MM-DD${TIME_ZONE}`],
	[XSD.gYear, `[-]YYYY${TIME_ZONE}`],
	[XSD.gYearMonth, `[-]YYYY-MM${TIME_ZONE}`],
	[XSD.hexBinary, 'pairs of hexadecimal digits'],
	[XSD.int, 'an integer from -2147483648 to 2147483647'],
	[XSD.integer, '[+|-]digits'],
	[XSD.long, 'an integer from -9223372036854775808 to 9223372036854775807'],
	[XSD.negativeInteger, 'an integer below 0'],
	[XSD.nonNegativeInteger, 'an integer of 0 or more'],
	[XSD.nonPositiveInteger, 'an integer of 0 or less'],
	[XSD.positiveInteger, 'an integer above 0'],
	[XSD.short, 'an integer from -32768 to 32767'],
	[XSD.time, `hh:mm:ss[.s]${TIME_ZONE}`],
	[XSD.unsignedByte, 'an integer from 0 to 255'],
	[XSD.unsignedInt, 'an integer from 0 to 4294967295'],
	[XSD.unsignedLong, 'an integer from 0 to 18446744073709551615'],
	[XSD.unsignedShort, 'an integer from 0 to 65535']
]);

/**
 * The names of the months, from January, which the message on a day its month lacks names.
 */
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * The shapes of text a plain string is offered a datatype for, in the order they are tried: a date
 * and time before a date, a whole number before a decimal one.
 */
const SUGGESTIONS: readonly { pattern: RegExp; datatype: string }[] = [
	{ pattern: /^-?\d{4,}-\d{2}-\d{2}T\d{2}:\d{2}/, datatype: XSD.dateTime },
	{ pattern: /^-?\d{4,}-\d{2}-\d{2}(Z|[+-]\d{2}:\d{2})?$/, datatype: XSD.date },
	{ pattern: /^[+-]?\d+$/, datatype: XSD.integer },
	{ pattern: /^[+-]?(\d+\.\d*|\.\d+)$/, datatype: XSD.decimal },
	{ pattern: /^(true|false)$/, datatype: XSD.boolean },
	{ pattern: /^https?:\/\/\S+$/, datatype: XSD.anyURI }
];

/**
 * Checks the text of literals of the XSD datatypes, by the rules SHACL validation checks them with.
 */
const XSD_VALIDATION = new XsdValidation();

/**
 * What a text of a datatype must be beyond the rules of the XSD validation: a date names a day its
 * month has, and a URI holds no white space.
 */
const FURTHER_CHECKS: ReadonlyMap<string, (text: string) => boolean> = new Map([
	[XSD.date, _hasExistingDay],
	[XSD.dateTime, _hasExistingDay],
	[XSD.anyURI, (text: string) => !/\s/.test(text)]
]);

/**
 * What is known about the datatypes of literals: which of them are numbers, and which text each
 * takes by the lexical rules of XSD, as SHACL validation checks them.
 */
export class LiteralDatatypes {
	/**
	 * Indicate whether the values of a datatype are numbers.
	 * @param iri The IRI of the datatype.
	 * @returns `true` for a numeric datatype.
	 */
	static isNumeric(iri: string): boolean {
		return NUMERIC.has(iri);
	}

	/**
	 * Indicate whether a literal is text: a plain string or a string in a language.
	 * @param literal The literal.
	 * @returns `true` for text.
	 */
	static isText(literal: Literal): boolean {
		return literal.language !== '' || literal.datatype.value === XSD.string;
	}

	/**
	 * Indicate whether a text is a value of a datatype, by the lexical rules of XSD for its
	 * datatypes, with a day that exists in its month for dates and no white space in URIs. A
	 * datatype of another vocabulary takes any text.
	 * @param iri The IRI of the datatype.
	 * @param text The text.
	 * @returns `true` when the text fits.
	 */
	static fits(iri: string, text: string): boolean {
		const literal = RdfDataFactory.literal(text, RdfDataFactory.namedNode(iri));

		return XSD_VALIDATION.validateSimple(literal) && (FURTHER_CHECKS.get(iri)?.(text) ?? true);
	}

	/**
	 * Indicate whether a term fits its datatype: a literal whose text its datatype takes, or a
	 * term that is no typed literal.
	 * @param term The term.
	 * @returns `true` when the term fits.
	 */
	static fitsTerm(term: Term): boolean {
		return term.termType !== 'Literal' || LiteralDatatypes.fits(term.datatype.value, term.value);
	}

	/**
	 * Why a text is no value of a datatype, as the message on it says after its first words: the
	 * month or the day a date lacks, else the text the datatype expects.
	 * @param iri The IRI of the datatype.
	 * @param text The text, which does not fit the datatype.
	 * @returns The reason, such as `there is no month 13` or `expected true, false, 1 or 0`, or
	 * `undefined` for a datatype nothing is known about.
	 */
	static problemOf(iri: string, text: string): string | undefined {
		const date = DATED.has(iri) ? _missingDateOf(text) : undefined;
		const expected = EXPECTED_TEXTS.get(iri);

		return date ?? (expected ? `expected ${expected}` : undefined);
	}

	/**
	 * The datatype a plain string looks like a value of: a date and time, a date, a whole or a
	 * decimal number, a boolean or a web address, where the text is a value of it.
	 * @param text The text.
	 * @returns The IRI of the datatype, or `undefined` where the text looks like none.
	 */
	static suggest(text: string): string | undefined {
		return SUGGESTIONS.find(entry => entry.pattern.test(text) && LiteralDatatypes.fits(entry.datatype, text))?.datatype;
	}
}

/**
 * What a date names that the calendar lacks: a month outside 01 to 12, a day 00, or a day its
 * month does not have.
 * @param text The text of a date, or of a date and time.
 * @returns The reason, such as `there is no month 13` or `February 2021 has 28 days`, or
 * `undefined` where the text names no such date.
 */
function _missingDateOf(text: string): string | undefined {
	const match = DATE_START.exec(text);

	if (!match) {
		return undefined;
	}

	const [year, month, day] = [Number(match[1]) * (text.startsWith('-') ? -1 : 1), Number(match[2]), Number(match[3])];

	if (month < 1 || month > 12) {
		return `there is no month ${match[2]}`;
	}

	if (day < 1) {
		return `there is no day ${match[3]}`;
	}

	const days = _daysInMonth(year, month);

	return day > days ? `${MONTH_NAMES[month - 1]} ${match[1]} has ${days} days` : undefined;
}

/**
 * Indicate whether the day a date names exists in its month, as the 29th of February does in a leap
 * year only. A text that names no date passes, as the lexical rules judge it.
 * @param text The text of a date, or of a date and time.
 * @returns `true` when the day exists.
 */
function _hasExistingDay(text: string): boolean {
	const match = DATE_START.exec(text);

	if (!match) {
		return true;
	}

	const [year, month, day] = [Number(match[1]) * (text.startsWith('-') ? -1 : 1), Number(match[2]), Number(match[3])];

	return day <= _daysInMonth(year, month);
}

/**
 * The number of days of a month in the proleptic Gregorian calendar XSD dates are written in.
 * @param year The year, where 0 is the year before 1.
 * @param month The month, from 1.
 * @returns The number of days.
 */
function _daysInMonth(year: number, month: number): number {
	if (month === 2) {
		const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

		return leap ? 29 : 28;
	}

	return [4, 6, 9, 11].includes(month) ? 30 : 31;
}
