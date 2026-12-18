import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { Diagnostic, DiagnosticSeverity } from 'vscode-languageserver-types';
import { XsdDatatypeValidationLinter } from './xsd-datatype-validation-linter';

vi.mock('@faubulous/mentor-rdf-serializers', () => ({}));

/**
 * The XSD namespace.
 */
const XSD_NAMESPACE = 'http://www.w3.org/2001/XMLSchema#';

/**
 * Create a token of a type with a text at an offset.
 * @param name The name of the token type.
 * @param image The text of the token.
 * @param offset The offset of the token's first character.
 * @returns The token.
 */
function makeToken(name: string, image: string, offset = 0) {
	return {
		tokenType: { name },
		image,
		startOffset: offset,
		endOffset: offset + image.length - 1,
		startLine: 1,
		startColumn: 1,
		endLine: 1,
		endColumn: image.length,
	};
}

/**
 * Build a [literal, ^^, datatype] token triple.
 * @param literalImage The text of the literal token, quotes included.
 * @param datatypeImage The text of the datatype token: an IRI reference or a prefixed name.
 * @param literalTokenType The name of the literal token type.
 * @returns The tokens.
 */
function makeTypedLiteralTokens(literalImage: string, datatypeImage: string, literalTokenType = 'STRING_LITERAL_QUOTE') {
	const datatypeTokenType = datatypeImage.startsWith('<') ? 'IRIREF' : 'PNAME_LN';

	return [
		makeToken(literalTokenType, literalImage, 0),
		makeToken('DCARET', '^^', literalImage.length),
		makeToken(datatypeTokenType, datatypeImage, literalImage.length + 2)
	];
}

/**
 * Run the linter over tokens, as the linting service does, in a document of the tokens' texts.
 * @param linter The linter.
 * @param tokens The tokens, without gaps between them.
 * @param prefixes The prefixes declared in the document.
 * @returns The diagnostics.
 */
function lint(linter: XsdDatatypeValidationLinter, tokens: any[], prefixes: Record<string, string> = {}): Diagnostic[] {
	const content = tokens.map(token => token.image).join('');
	const document = TextDocument.create('file:///test.ttl', 'turtle', 1, content);
	const context = { positionAt: (offset: number) => document.positionAt(offset), content, tokens, prefixes } as any;

	return tokens.flatMap((token, index) => linter.visitToken(context, token, index));
}

/**
 * Lint the literal `"<lexicalForm>"^^xsd:<localName>` written with a full datatype IRI.
 * @param linter The linter.
 * @param lexicalForm The lexical form.
 * @param localName The local name of the XSD datatype.
 * @returns The diagnostics.
 */
function lintXsdLiteral(linter: XsdDatatypeValidationLinter, lexicalForm: string, localName: string): Diagnostic[] {
	return lint(linter, makeTypedLiteralTokens(`"${lexicalForm}"`, `<${XSD_NAMESPACE}${localName}>`));
}

describe('XsdDatatypeValidationLinter', () => {
	let linter: XsdDatatypeValidationLinter;

	beforeEach(() => {
		linter = new XsdDatatypeValidationLinter();
	});

	describe('token handling', () => {
		it('returns no diagnostics when there are no DoubleCaret tokens', () => {
			expect(lint(linter, [makeToken('PNAME_LN', 'ex:Thing')])).toHaveLength(0);
		});

		it('skips a DoubleCaret at the end of the token stream', () => {
			const tokens = [makeToken('STRING_LITERAL_QUOTE', '"hello"', 0), makeToken('DCARET', '^^', 7)];

			expect(lint(linter, tokens)).toHaveLength(0);
		});

		it('skips a DoubleCaret at the start of the token stream', () => {
			const tokens = [makeToken('DCARET', '^^', 0), makeToken('PNAME_LN', 'xsd:int', 2)];

			expect(lint(linter, tokens, { xsd: XSD_NAMESPACE })).toHaveLength(0);
		});

		it('returns no diagnostics for datatypes it does not recognize', () => {
			expect(lint(linter, makeTypedLiteralTokens('"anything"', '<http://example.org/myType>'))).toHaveLength(0);
		});

		it('resolves the datatype from a prefixed name', () => {
			const diagnostics = lint(linter, makeTypedLiteralTokens('"yes"', 'xsd:boolean'), { xsd: XSD_NAMESPACE });

			expect(diagnostics).toHaveLength(1);
			expect(diagnostics[0].message).toBe('The value is not a valid xsd:boolean: expected true, false, 1 or 0.');
		});

		it('checks the text between triple quotes of a long string', () => {
			const tokens = makeTypedLiteralTokens('"""true"""', `<${XSD_NAMESPACE}boolean>`, 'STRING_LITERAL_LONG_QUOTE');

			expect(lint(linter, tokens)).toHaveLength(0);
		});

		it('checks the text between single quotes', () => {
			const tokens = makeTypedLiteralTokens("'42'", `<${XSD_NAMESPACE}integer>`, 'STRING_LITERAL_SINGLE_QUOTE');

			expect(lint(linter, tokens)).toHaveLength(0);
		});
	});

	describe('escape sequences', () => {
		it.each([
			['\\u0031', 'integer'],
			['\\U00000031\\u0032', 'int'],
			['a\\tb', 'string'],
			['\\u0074rue', 'boolean']
		])('decodes "%s" before checking it as xsd:%s', (lexicalForm, localName) => {
			expect(lintXsdLiteral(linter, lexicalForm, localName)).toHaveLength(0);
		});

		it.each([
			['a\\tb', 'token'],
			['a\\nb', 'normalizedString'],
			['\\u0020en', 'language'],
			['\\UFFFFFFFF', 'integer']
		])('reports "%s"^^xsd:%s, whose decoded lexical form is ill-typed', (lexicalForm, localName) => {
			expect(lintXsdLiteral(linter, lexicalForm, localName)).toHaveLength(1);
		});
	});

	describe('diagnostics', () => {
		it('reports a warning over the literal', () => {
			const diagnostics = lintXsdLiteral(linter, '1.5', 'integer');

			expect(diagnostics).toHaveLength(1);
			expect(diagnostics[0].severity).toBe(DiagnosticSeverity.Warning);
			expect(diagnostics[0].range).toEqual({ start: { line: 0, character: 0 }, end: { line: 0, character: 5 } });
		});

		it('names the datatype and its expected lexical forms', () => {
			expect(lintXsdLiteral(linter, '128', 'byte')[0].message).toBe('The value is not a valid xsd:byte: expected an integer from -128 to 127.');
		});
	});

	describe('lexical spaces', () => {
		it.each([
			['abc12', 'byte'],
			['12abc', 'byte'],
			['1.5', 'integer'],
			['12abc', 'int'],
			['2147483648', 'int'],
			['1e5', 'decimal'],
			['12abc', 'double'],
			['-NaN', 'float'],
			['2023-02-30', 'date'],
			['x2024-01-31', 'date'],
			['2024-01-31T12:30:00x', 'dateTime'],
			['P1Yx', 'duration'],
			['x12:30:00Z', 'time'],
			['12:30:00Zx', 'time'],
			['deadBEE', 'base64Binary'],
			['abc', 'hexBinary'],
			['yes', 'boolean'],
			['0', 'positiveInteger'],
			['1', 'negativeInteger']
		])('reports "%s"^^xsd:%s', (lexicalForm, localName) => {
			expect(lintXsdLiteral(linter, lexicalForm, localName)).toHaveLength(1);
		});

		it.each([
			['127', 'byte'],
			['-42', 'integer'],
			['1.5', 'decimal'],
			['1e5', 'double'],
			['-INF', 'float'],
			['NaN', 'double'],
			['2024-02-29', 'date'],
			['2024-01-31T12:30:00Z', 'dateTime'],
			['P1Y2M3DT4H5M6.7S', 'duration'],
			['12:30:00Z', 'time'],
			['SGVsbG8=', 'base64Binary'],
			['deadBEEF', 'hexBinary'],
			['1', 'boolean'],
			['http://example.org/', 'anyURI']
		])('accepts "%s"^^xsd:%s', (lexicalForm, localName) => {
			expect(lintXsdLiteral(linter, lexicalForm, localName)).toHaveLength(0);
		});
	});
});
