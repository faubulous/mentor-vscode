import { describe, it, expect } from 'vitest';
import { XSD, _XSD } from '@faubulous/mentor-rdf';
import { XsdLexicalSpace } from './xsd-lexical-space';

/**
 * Declare the tests of one datatype: each valid lexical form is not ill-typed, each invalid one is.
 * @param datatype The IRI of the datatype.
 * @param valid Lexical forms in the lexical space.
 * @param invalid Lexical forms outside the lexical space.
 */
function describeLexicalSpace(datatype: string, valid: string[], invalid: string[]): void {
	describe(datatype.replace(_XSD, 'xsd:'), () => {
		it.each(valid)('accepts %j', lexicalForm => {
			expect(XsdLexicalSpace.isIllTyped(datatype, lexicalForm)).toBe(false);
		});

		it.each(invalid)('rejects %j', lexicalForm => {
			expect(XsdLexicalSpace.isIllTyped(datatype, lexicalForm)).toBe(true);
		});
	});
}

describe('XsdLexicalSpace', () => {
	describe('datatypes that are not recognized', () => {
		it.each([
			'http://example.org/myType',
			XSD.QName,
			XSD.ID,
			`${_XSD}unknown`
		])('never finds a literal of %s ill-typed', datatype => {
			expect(XsdLexicalSpace.isIllTyped(datatype, 'anything at all')).toBe(false);
		});
	});

	describe('string family', () => {
		describeLexicalSpace(XSD.string, ['', 'hello', ' spaced ', 'a\tb\nc\rd', '😀', ''], ['\uD800', 'a\uDFFFb', '\u0000', '￾', '\u0008']);
		describeLexicalSpace(XSD.anyURI, ['', 'http://example.org/a#b', 'relative/path', 'urn:isbn:0451450523', 'with space'], ['\u0000', '\uD800']);
		describeLexicalSpace(XSD.normalizedString, ['', 'a b', '  leading and trailing  '], ['a\tb', 'a\nb', 'a\rb']);
		describeLexicalSpace(XSD.token, ['', 'a', 'a b c'], [' a', 'a ', 'a  b', 'a\tb']);
		describeLexicalSpace(XSD.language, ['en', 'en-US', 'de-CH-1996', 'x-private1'], ['', 'en_US', 'abcdefghi', 'en-', '-en', 'en US', '1en']);
		describeLexicalSpace(XSD.NMTOKEN, ['abc', '123', '-.:_', 'a·b'], ['', 'a b', 'a,b']);
		describeLexicalSpace(XSD.Name, ['abc', ':abc', '_a1', 'é', 'a:b'], ['', '1abc', '-abc', 'a b']);
		describeLexicalSpace(XSD.NCName, ['abc', '_a1', 'a-b.c'], ['', 'a:b', ':abc', '1abc']);
	});

	describe('boolean family', () => {
		describeLexicalSpace(XSD.boolean, ['true', 'false', '1', '0'], ['', 'TRUE', 'True', 'yes', ' true', 'true ', '01']);
	});

	describe('numeric family', () => {
		describeLexicalSpace(XSD.decimal, ['0', '-1.5', '+.5', '.5', '1.', '007.10'], ['', '1e5', '1E5', '.', '+', '1.2.3', '12abc', 'abc12', 'INF', 'NaN', ' 1', '1,5']);

		for (const datatype of [XSD.float, XSD.double]) {
			describeLexicalSpace(datatype, ['0', '-1.5', '.5', '1.', '1e5', '1E-5', '-1.5e+10', '1e400', 'INF', '-INF', '+INF', 'NaN'], ['', 'e5', '1e', '1.5e1.5', 'inf', 'Infinity', '-NaN', '+NaN', 'nan', '12abc', ' 1']);
		}
	});

	describe('integer family', () => {
		describeLexicalSpace(XSD.integer, ['0', '-0', '+42', '007', '123456789012345678901234567890'], ['', '1.5', '1.0', '12abc', 'abc12', '1e5', '+', ' 1', '1 ']);
		describeLexicalSpace(XSD.long, ['-9223372036854775808', '9223372036854775807'], ['-9223372036854775809', '9223372036854775808', '1.5']);
		describeLexicalSpace(XSD.int, ['-2147483648', '2147483647', '+0'], ['-2147483649', '2147483648', '12abc', '1.5']);
		describeLexicalSpace(XSD.short, ['-32768', '32767'], ['-32769', '32768']);
		describeLexicalSpace(XSD.byte, ['-128', '127', '-0', '0127'], ['-129', '128', 'abc12', '12abc', '1.5']);
		describeLexicalSpace(XSD.unsignedLong, ['0', '18446744073709551615'], ['-1', '18446744073709551616']);
		describeLexicalSpace(XSD.unsignedInt, ['0', '4294967295'], ['-1', '4294967296']);
		describeLexicalSpace(XSD.unsignedShort, ['0', '65535'], ['-1', '65536']);
		describeLexicalSpace(XSD.unsignedByte, ['0', '255', '-0'], ['-1', '256']);
		describeLexicalSpace(XSD.positiveInteger, ['1', '+1', '99999999999999999999'], ['0', '-0', '-1']);
		describeLexicalSpace(XSD.nonNegativeInteger, ['0', '-0', '1'], ['-1']);
		describeLexicalSpace(XSD.negativeInteger, ['-1', '-99999999999999999999'], ['0', '-0', '1']);
		describeLexicalSpace(XSD.nonPositiveInteger, ['0', '-0', '-1'], ['1', '+1']);
	});

	describe('date and time family', () => {
		describeLexicalSpace(XSD.dateTime, [
			'2024-01-31T12:30:00',
			'2024-01-31T12:30:00.123',
			'2024-01-31T12:30:00Z',
			'2024-01-31T12:30:00+14:00',
			'2024-01-31T12:30:00-13:59',
			'2024-01-31T24:00:00',
			'2024-01-31T24:00:00.000',
			'2024-02-29T00:00:00',
			'-0044-03-15T12:00:00',
			'0000-01-01T00:00:00',
			'12345-01-01T00:00:00'
		], [
			'',
			'2024-01-31',
			'2024-01-31T12:30',
			'2024-01-31T12:30:00+14:01',
			'2024-01-31T12:30:00+15:00',
			'2024-01-31T24:00:01',
			'2024-01-31T24:00:00.5',
			'2024-01-31T25:00:00',
			'2024-01-31 12:30:00',
			'2023-02-29T00:00:00',
			'2024-04-31T00:00:00',
			'024-01-01T00:00:00',
			'01234-01-01T00:00:00',
			'x2024-01-31T12:30:00'
		]);
		describeLexicalSpace(XSD.dateTimeStamp, ['2024-01-31T12:30:00Z', '2024-01-31T12:30:00-05:00'], ['2024-01-31T12:30:00', '2023-02-29T00:00:00Z']);
		describeLexicalSpace(XSD.date, [
			'2024-01-31',
			'2024-01-31Z',
			'2024-01-31+01:00',
			'2024-02-29',
			'2000-02-29',
			'0000-02-29',
			'-0004-02-29',
			'2024-06-30'
		], [
			'',
			'2024-1-31',
			'2024-13-01',
			'2024-00-10',
			'2024-01-32',
			'2023-02-29',
			'1900-02-29',
			'2023-02-30',
			'2024-04-31',
			'2024-06-31',
			'2024-09-31',
			'2024-11-31',
			'-0001-02-29',
			'2024-01-31T00:00:00',
			'x2024-01-31',
			'2024-01-31 '
		]);
		describeLexicalSpace(XSD.time, ['12:30:00', '12:30:00.5', '00:00:00Z', '23:59:59-05:00', '24:00:00', '24:00:00.000'], ['', '12:30', '24:00:00.5', '24:00:01', '12:60:00', '12:30:60', 'x12:30:00', '12:30:00x', '12:30:00 Z']);
		describeLexicalSpace(XSD.gYearMonth, ['2024-01', '2024-12Z', '-0044-03'], ['2024', '2024-13', '2024-1', '24-01']);
		describeLexicalSpace(XSD.gYear, ['2024', '0000', '-0044', '12345', '2024+01:00'], ['', '24', '01234', '2024-01']);
		describeLexicalSpace(XSD.gMonthDay, ['--01-31', '--02-29', '--04-30', '--12-25Z'], ['--02-30', '--04-31', '--13-01', '--01-32', '01-31']);
		describeLexicalSpace(XSD.gDay, ['---01', '---31', '---15Z'], ['---00', '---32', '--01', '---1']);
		describeLexicalSpace(XSD.gMonth, ['--01', '--12', '--05-05:00'], ['--00', '--13', '-01', '--1']);
	});

	describe('duration family', () => {
		describeLexicalSpace(XSD.duration, ['P1Y', 'P1M', 'P1D', 'PT1H', 'PT1M', 'PT1S', 'PT1.5S', '-P1Y2M3DT4H5M6.7S', 'P0D', 'P1YT1S'], ['', 'P', 'PT', '-P', 'P1DT', 'P1S', 'PT1D', 'P1.5Y', 'PT1.S', 'PT.5S', '1Y', 'P-1Y', 'P1M1Y', 'xP1Y', 'P1Y ']);
		describeLexicalSpace(`${_XSD}yearMonthDuration`, ['P1Y', 'P1M', 'P1Y2M', '-P1Y'], ['P1D', 'PT1H', 'P1Y1D', 'P']);
		describeLexicalSpace(`${_XSD}dayTimeDuration`, ['P1D', 'PT1H', 'P1DT2H3M4.5S', '-PT1S'], ['P1Y', 'P1M', 'P1M1D', 'P', 'PT']);
	});

	describe('binary family', () => {
		describeLexicalSpace(XSD.hexBinary, ['', '00', 'deadBEEF', '0FB7'], ['0', 'abc', 'GG', 'dead beef', 'abc12x']);
		describeLexicalSpace(XSD.base64Binary, ['', 'AAAA', 'SGVsbG8=', 'SGVsbA==', 'SGVs bG8=', 'TWFu'], ['A', 'AAA', 'SGVsbG8', 'SGVsbB==', 'SGVsbG9=', 'SGVsbG8==', '====', 'xyz!', 'AA AA ', ' AAAA', 'AAAA=AAA']);
	});
});
