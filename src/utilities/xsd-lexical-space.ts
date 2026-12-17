import { XSD, _XSD } from '@faubulous/mentor-rdf';

/**
 * The time zone a date or time may end with: `Z` or an offset of at most 14 hours.
 */
const TIME_ZONE = String.raw`(Z|(\+|-)((0[0-9]|1[0-3]):[0-5][0-9]|14:00))`;

/**
 * A year of at least four digits, with no leading zero beyond four digits; the year 0000 is allowed.
 */
const YEAR = String.raw`-?([1-9][0-9]{3,}|0[0-9]{3})`;

/**
 * A month from 01 to 12.
 */
const MONTH = '(0[1-9]|1[0-2])';

/**
 * A day from 01 to 31; whether the day exists in its month is checked separately.
 */
const DAY = '(0[1-9]|[12][0-9]|3[01])';

/**
 * A time of day, with 24:00:00 as the end of the day.
 */
const TIME = String.raw`(([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\.[0-9]+)?|24:00:00(\.0+)?)`;

/**
 * The seconds of a duration.
 */
const DURATION_SECONDS = String.raw`[0-9]+(\.[0-9]+)?S`;

/**
 * The time part of a duration: `T` followed by at least one of hours, minutes and seconds.
 */
const DURATION_TIME = `T(([0-9]+H)([0-9]+M)?(${DURATION_SECONDS})?|([0-9]+M)(${DURATION_SECONDS})?|(${DURATION_SECONDS}))`;

/**
 * The date part of a duration: at least one of years, months and days.
 */
const DURATION_DATE = '(([0-9]+Y)([0-9]+M)?([0-9]+D)?|([0-9]+M)([0-9]+D)?|([0-9]+D))';

/**
 * The characters of XML (the `Char` production), less the white space characters tab, line feed
 * and carriage return.
 */
const NON_WHITE_SPACE_CHARACTERS = String.raw`!-퟿-�\u{10000}-\u{10FFFF}`;

/**
 * The characters a name may start with (the `NameStartChar` production of XML), less the colon.
 */
const NAME_START_CHARACTERS = String.raw`A-Z_a-zÀ-ÖØ-öø-˿Ͱ-ͽͿ-῿‌-‍⁰-↏Ⰰ-⿯、-퟿豈-﷏ﷰ-�\u{10000}-\u{EFFFF}`;

/**
 * The characters a name may continue with besides its start characters (the `NameChar` production
 * of XML), less the colon.
 */
const NAME_CHARACTERS = String.raw`${NAME_START_CHARACTERS}\-.0-9·̀-ͯ‿-⁀`;

/**
 * The lexical spaces of the string datatypes, including `xsd:anyURI`, whose lexical space in XML
 * Schema 1.1 is any string of XML characters.
 */
const STRING_PATTERNS: ReadonlyMap<string, RegExp> = new Map([
	[XSD.string, _createPattern(String.raw`[\t\n\r ${NON_WHITE_SPACE_CHARACTERS}]*`)],
	[XSD.anyURI, _createPattern(String.raw`[\t\n\r ${NON_WHITE_SPACE_CHARACTERS}]*`)],
	[XSD.normalizedString, _createPattern(`[ ${NON_WHITE_SPACE_CHARACTERS}]*`)],
	[XSD.token, _createPattern(`([${NON_WHITE_SPACE_CHARACTERS}]+( [${NON_WHITE_SPACE_CHARACTERS}]+)*)?`)],
	[XSD.language, _createPattern('[a-zA-Z]{1,8}(-[a-zA-Z0-9]{1,8})*')],
	[XSD.NMTOKEN, _createPattern(`[:${NAME_CHARACTERS}]+`)],
	[XSD.Name, _createPattern(`[:${NAME_START_CHARACTERS}][:${NAME_CHARACTERS}]*`)],
	[XSD.NCName, _createPattern(`[${NAME_START_CHARACTERS}][${NAME_CHARACTERS}]*`)]
]);

/**
 * The lexical spaces of the primitive numeric datatypes: decimals without an exponent, and floating
 * point numbers with an optional exponent or one of the special values `INF`, `-INF`, `+INF` and `NaN`.
 */
const NUMERIC_PATTERNS: ReadonlyMap<string, RegExp> = new Map([
	[XSD.decimal, _createPattern(String.raw`(\+|-)?([0-9]+(\.[0-9]*)?|\.[0-9]+)`)],
	[XSD.float, _createPattern(String.raw`(\+|-)?([0-9]+(\.[0-9]*)?|\.[0-9]+)([Ee](\+|-)?[0-9]+)?|(\+|-)?INF|NaN`)],
	[XSD.double, _createPattern(String.raw`(\+|-)?([0-9]+(\.[0-9]*)?|\.[0-9]+)([Ee](\+|-)?[0-9]+)?|(\+|-)?INF|NaN`)]
]);

/**
 * The lexical space shared by `xsd:integer` and the datatypes derived from it.
 */
const INTEGER_PATTERN = _createPattern(String.raw`[\-+]?[0-9]+`);

/**
 * The inclusive bounds of `xsd:integer` and the datatypes derived from it; a missing bound is unbounded.
 */
const INTEGER_RANGES: ReadonlyMap<string, { minimum?: bigint, maximum?: bigint }> = new Map([
	[XSD.integer, {}],
	[XSD.nonPositiveInteger, { maximum: 0n }],
	[XSD.negativeInteger, { maximum: -1n }],
	[XSD.long, { minimum: -9223372036854775808n, maximum: 9223372036854775807n }],
	[XSD.int, { minimum: -2147483648n, maximum: 2147483647n }],
	[XSD.short, { minimum: -32768n, maximum: 32767n }],
	[XSD.byte, { minimum: -128n, maximum: 127n }],
	[XSD.nonNegativeInteger, { minimum: 0n }],
	[XSD.unsignedLong, { minimum: 0n, maximum: 18446744073709551615n }],
	[XSD.unsignedInt, { minimum: 0n, maximum: 4294967295n }],
	[XSD.unsignedShort, { minimum: 0n, maximum: 65535n }],
	[XSD.unsignedByte, { minimum: 0n, maximum: 255n }],
	[XSD.positiveInteger, { minimum: 1n }]
]);

/**
 * The lexical spaces of the date and time datatypes, before the check that a day exists in its month.
 */
const DATE_TIME_PATTERNS: ReadonlyMap<string, RegExp> = new Map([
	[XSD.dateTime, _createPattern(`${YEAR}-${MONTH}-${DAY}T${TIME}${TIME_ZONE}?`)],
	[XSD.dateTimeStamp, _createPattern(`${YEAR}-${MONTH}-${DAY}T${TIME}${TIME_ZONE}`)],
	[XSD.date, _createPattern(`${YEAR}-${MONTH}-${DAY}${TIME_ZONE}?`)],
	[XSD.time, _createPattern(`${TIME}${TIME_ZONE}?`)],
	[XSD.gYearMonth, _createPattern(`${YEAR}-${MONTH}${TIME_ZONE}?`)],
	[XSD.gYear, _createPattern(`${YEAR}${TIME_ZONE}?`)],
	[XSD.gMonthDay, _createPattern(`--${MONTH}-${DAY}${TIME_ZONE}?`)],
	[XSD.gDay, _createPattern(`---${DAY}${TIME_ZONE}?`)],
	[XSD.gMonth, _createPattern(`--${MONTH}${TIME_ZONE}?`)]
]);

/**
 * The year, month and day a date or a date and time starts with.
 */
const DATE_START = /^(-?[0-9]+)-([0-9]{2})-([0-9]{2})/;

/**
 * The month and day of an `xsd:gMonthDay`.
 */
const MONTH_DAY_START = /^--([0-9]{2})-([0-9]{2})/;

/**
 * The lexical spaces of the duration datatypes. The seconds follow the regular expression the
 * specification gives, which requires digits on both sides of a decimal point.
 */
const DURATION_PATTERNS: ReadonlyMap<string, RegExp> = new Map([
	[XSD.duration, _createPattern(`-?P(${DURATION_DATE}(${DURATION_TIME})?|${DURATION_TIME})`)],
	[`${_XSD}yearMonthDuration`, _createPattern('-?P(([0-9]+Y)([0-9]+M)?|([0-9]+M))')],
	[`${_XSD}dayTimeDuration`, _createPattern(`-?P(([0-9]+D)(${DURATION_TIME})?|${DURATION_TIME})`)]
]);

/**
 * The lexical spaces of the binary datatypes: pairs of hexadecimal digits, and Base64 in groups of
 * four characters with optional single spaces between them and `=` padding at the end, but no
 * space at the end.
 */
const BINARY_PATTERNS: ReadonlyMap<string, RegExp> = new Map([
	[XSD.hexBinary, _createPattern('([0-9a-fA-F]{2})*')],
	[XSD.base64Binary, _createPattern('((([A-Za-z0-9+/] ?){4})*(([A-Za-z0-9+/] ?){3}[A-Za-z0-9+/]|([A-Za-z0-9+/] ?){2}[AEIMQUYcgkosw048] ?=|[A-Za-z0-9+/] ?[AQgw] ?= ?=))?')]
]);

/**
 * The lexical space of `xsd:boolean`.
 */
const BOOLEAN_PATTERN = _createPattern('true|false|1|0');

/**
 * Checks whether a lexical form is in the lexical space of one datatype of a family.
 */
type LexicalSpaceCheck = (datatype: string, lexicalForm: string) => boolean;

/**
 * The lexical spaces of the XSD datatypes that RDF 1.1 supports, by the rules of XML Schema 1.1
 * Part 2: Datatypes. As RDF applies no white space normalization, a lexical form with surrounding
 * white space is outside the lexical space of every datatype but the string types.
 *
 * Covers the datatypes of RDF 1.1 Concepts §5.1; the XML-specific datatypes RDF excludes, such as
 * `xsd:QName` and `xsd:ID`, are not recognized.
 *
 * @see https://www.w3.org/TR/xmlschema11-2/
 * @see https://www.w3.org/TR/rdf11-concepts/#xsd-datatypes
 */
export class XsdLexicalSpace {
	/**
	 * The check of each recognized datatype, by the IRI of the datatype.
	 */
	private static readonly _checksByDatatype: ReadonlyMap<string, LexicalSpaceCheck> = XsdLexicalSpace._createChecksByDatatype();

	/**
	 * Indicate whether a literal is ill-typed in the sense of RDF 1.1: its datatype is recognized
	 * and its lexical form is not in the lexical space of the datatype. A literal of a datatype that
	 * is not recognized is never ill-typed.
	 * @param datatype The IRI of the datatype of the literal.
	 * @param lexicalForm The lexical form of the literal, with escape sequences decoded.
	 * @returns `true` when the lexical form is outside the lexical space of a recognized datatype.
	 */
	static isIllTyped(datatype: string, lexicalForm: string): boolean {
		const check = XsdLexicalSpace._checksByDatatype.get(datatype);

		return check !== undefined && !check(datatype, lexicalForm);
	}

	/**
	 * Create the map from each recognized datatype to the check of its family.
	 * @returns The checks by datatype IRI.
	 */
	private static _createChecksByDatatype(): Map<string, LexicalSpaceCheck> {
		const families: [Iterable<string>, LexicalSpaceCheck][] = [
			[STRING_PATTERNS.keys(), XsdLexicalSpace._isStringForm],
			[[XSD.boolean], XsdLexicalSpace._isBooleanForm],
			[NUMERIC_PATTERNS.keys(), XsdLexicalSpace._isNumericForm],
			[INTEGER_RANGES.keys(), XsdLexicalSpace._isIntegerForm],
			[DATE_TIME_PATTERNS.keys(), XsdLexicalSpace._isDateTimeForm],
			[DURATION_PATTERNS.keys(), XsdLexicalSpace._isDurationForm],
			[BINARY_PATTERNS.keys(), XsdLexicalSpace._isBinaryForm]
		];

		return new Map(families.flatMap(([datatypes, check]) => [...datatypes].map(datatype => [datatype, check] as const)));
	}

	/**
	 * Check a lexical form of a string datatype, a name or token datatype, or `xsd:anyURI`.
	 * @param datatype The IRI of the datatype.
	 * @param lexicalForm The lexical form.
	 * @returns `true` when the lexical form is in the lexical space.
	 */
	private static _isStringForm(datatype: string, lexicalForm: string): boolean {
		return STRING_PATTERNS.get(datatype)?.test(lexicalForm) ?? false;
	}

	/**
	 * Check a lexical form of `xsd:boolean`.
	 * @param _datatype The IRI of the datatype.
	 * @param lexicalForm The lexical form.
	 * @returns `true` for `true`, `false`, `1` and `0`.
	 */
	private static _isBooleanForm(_datatype: string, lexicalForm: string): boolean {
		return BOOLEAN_PATTERN.test(lexicalForm);
	}

	/**
	 * Check a lexical form of `xsd:decimal`, `xsd:float` or `xsd:double`. Floating point numbers too
	 * large for their datatype are in the lexical space; they map to an infinite value.
	 * @param datatype The IRI of the datatype.
	 * @param lexicalForm The lexical form.
	 * @returns `true` when the lexical form is in the lexical space.
	 */
	private static _isNumericForm(datatype: string, lexicalForm: string): boolean {
		return NUMERIC_PATTERNS.get(datatype)?.test(lexicalForm) ?? false;
	}

	/**
	 * Check a lexical form of `xsd:integer` or a datatype derived from it, including its bounds.
	 * @param datatype The IRI of the datatype.
	 * @param lexicalForm The lexical form.
	 * @returns `true` when the lexical form is an integer within the bounds of the datatype.
	 */
	private static _isIntegerForm(datatype: string, lexicalForm: string): boolean {
		const range = INTEGER_RANGES.get(datatype);

		if (!range || !INTEGER_PATTERN.test(lexicalForm)) {
			return false;
		}

		const value = BigInt(lexicalForm);

		return (range.minimum === undefined || value >= range.minimum) && (range.maximum === undefined || value <= range.maximum);
	}

	/**
	 * Check a lexical form of a date and time datatype, including that its day exists in its month.
	 * @param datatype The IRI of the datatype.
	 * @param lexicalForm The lexical form.
	 * @returns `true` when the lexical form is in the lexical space.
	 */
	private static _isDateTimeForm(datatype: string, lexicalForm: string): boolean {
		const pattern = DATE_TIME_PATTERNS.get(datatype);

		return pattern !== undefined && pattern.test(lexicalForm) && XsdLexicalSpace._hasExistingDay(lexicalForm);
	}

	/**
	 * Check a lexical form of `xsd:duration`, `xsd:yearMonthDuration` or `xsd:dayTimeDuration`.
	 * @param datatype The IRI of the datatype.
	 * @param lexicalForm The lexical form.
	 * @returns `true` when the lexical form is in the lexical space.
	 */
	private static _isDurationForm(datatype: string, lexicalForm: string): boolean {
		return DURATION_PATTERNS.get(datatype)?.test(lexicalForm) ?? false;
	}

	/**
	 * Check a lexical form of `xsd:hexBinary` or `xsd:base64Binary`.
	 * @param datatype The IRI of the datatype.
	 * @param lexicalForm The lexical form.
	 * @returns `true` when the lexical form is in the lexical space.
	 */
	private static _isBinaryForm(datatype: string, lexicalForm: string): boolean {
		return BINARY_PATTERNS.get(datatype)?.test(lexicalForm) ?? false;
	}

	/**
	 * Indicate whether the day of a date, a date and time or a month and day exists in its month,
	 * as the Day-of-month constraints of XML Schema 1.1 require. Without a year, as in
	 * `xsd:gMonthDay`, the 29th of February exists.
	 * @param lexicalForm A lexical form that matches the pattern of its datatype.
	 * @returns `true` when the day exists, or the lexical form names no day of a month.
	 */
	private static _hasExistingDay(lexicalForm: string): boolean {
		const date = DATE_START.exec(lexicalForm);

		if (date) {
			return Number(date[3]) <= XsdLexicalSpace._getDaysInMonth(Number(date[2]), BigInt(date[1]));
		}

		const monthDay = MONTH_DAY_START.exec(lexicalForm);

		if (monthDay) {
			return Number(monthDay[2]) <= XsdLexicalSpace._getDaysInMonth(Number(monthDay[1]));
		}

		return true;
	}

	/**
	 * Get the number of days of a month in the proleptic Gregorian calendar, where the year 0000 is
	 * a leap year.
	 * @param month The month, from 1 to 12.
	 * @param year The year, of any size; without one, February has 29 days.
	 * @returns The number of days.
	 */
	private static _getDaysInMonth(month: number, year?: bigint): number {
		if (month === 2) {
			const isLeapYear = year === undefined || (year % 4n === 0n && (year % 100n !== 0n || year % 400n === 0n));

			return isLeapYear ? 29 : 28;
		}

		return [4, 6, 9, 11].includes(month) ? 30 : 31;
	}
}

/**
 * Create a regular expression that matches a whole lexical form against a pattern.
 * @param pattern The pattern, without anchors.
 * @returns The anchored regular expression, in Unicode mode so that patterns can name code points
 * outside the Basic Multilingual Plane.
 */
function _createPattern(pattern: string): RegExp {
	return new RegExp(`^(${pattern})$`, 'u');
}
