import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import { _RDFS, _SKOS, _XSD } from '@faubulous/mentor-rdf';
import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { EditOperation } from '@src/services/editing/edit-operation';
import { EX, SynthesisFixtureOptions, synthesizeDocument, synthesizePlan } from '@src/utilities/mocks/edit-synthesis-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

const BODY = 'ex:s ex:p 1 .\n';

const DOT = '@prefix dct: <http://purl.org/dc/terms/> .';

/**
 * The declarations of the test documents, as `createSynthesisInput` writes them.
 */
const PREAMBLE = `@prefix ex: <${EX}> .\n@prefix rdfs: <${_RDFS}> .\n@prefix xsd: <${_XSD}> .\n\n`;

/**
 * Declare the SKOS namespace as `skos`.
 * @param prefix The prefix, `skos` when omitted.
 * @param namespace The namespace, the SKOS namespace when omitted.
 * @returns The operation.
 */
function declare(prefix = 'skos', namespace = _SKOS): EditOperation {
	return { op: 'declarePrefix', prefix, namespace };
}

/**
 * Declare prefixes in the test document and return it whole.
 * @param operations The operations.
 * @param options How the document is written.
 * @returns The edited document, or the rejection.
 */
function edit(operations: EditOperation[], options: SynthesisFixtureOptions = {}): string {
	return synthesizeDocument(BODY, operations, options);
}

describe('PrefixOperations.declarePrefixes', () => {
	it('declares a prefix after the last declaration, in the form of the declarations', () => {
		expect(edit([declare()])).toBe(`${PREAMBLE.trimEnd()}\n@prefix skos: <${_SKOS}> .\n\n${BODY}`);
	});

	it('keeps sorted declarations sorted where the settings ask for it, and appends to unsorted ones', () => {
		const unsorted = `@prefix xsd: <${_XSD}> .\n@prefix ex: <${EX}> .\n\n`;

		expect(edit([declare()], { style: { sortPrefixes: true } })).toBe(`@prefix ex: <${EX}> .\n@prefix rdfs: <${_RDFS}> .\n@prefix skos: <${_SKOS}> .\n@prefix xsd: <${_XSD}> .\n\n${BODY}`);
		expect(edit([declare()], { style: { sortPrefixes: true }, preamble: unsorted })).toBe(`${unsorted.trimEnd()}\n@prefix skos: <${_SKOS}> .\n\n${BODY}`);
	});

	it('writes the SPARQL form in the case of the declaration it follows', () => {
		const preamble = `PREFIX ex: <${EX}>\nprefix rdfs: <${_RDFS}>\n\n`;

		expect(edit([declare()], { preamble })).toBe(`${preamble.trimEnd()}\nprefix skos: <${_SKOS}>\n\n${BODY}`);
	});

	it('starts a document without declarations with the declaration and an empty line', () => {
		expect(synthesizeDocument(`<${EX}s> <${EX}p> 1 .\n`, [declare()], { preamble: '' })).toBe(`PREFIX skos: <${_SKOS}>\n\n<${EX}s> <${EX}p> 1 .\n`);
	});

	it('inserts after the comment that ends the line of the last declaration, and after a last line without a line break', () => {
		expect(synthesizeDocument('', [declare()], { preamble: `${DOT} # terms\n` })).toBe(`${DOT} # terms\n@prefix skos: <${_SKOS}> .\n`);
		expect(synthesizeDocument('', [declare()], { preamble: DOT })).toBe(`${DOT}\n@prefix skos: <${_SKOS}> .`);
	});

	it('writes the declarations of one action at one place in the order given', () => {
		expect(edit([declare(), declare('dct', 'http://purl.org/dc/terms/')])).toBe(`${PREAMBLE.trimEnd()}\n@prefix skos: <${_SKOS}> .\n@prefix dct: <http://purl.org/dc/terms/> .\n\n${BODY}`);
	});

	it('lets the other operations of the action write their terms with the prefix, wherever it is listed', () => {
		const subject = RdfDataFactory.namedNode(`${EX}s`);
		const values = [{ kind: 'term' as const, term: RdfDataFactory.namedNode(`${_SKOS}Concept`) }];

		expect(edit([{ op: 'setValues', subject, predicate: `${EX}q`, values }, declare()])).toBe(`${PREAMBLE.trimEnd()}\n@prefix skos: <${_SKOS}> .\n\nex:s ex:p 1 ;\n    ex:q skos:Concept .\n`);
	});

	it('changes nothing where the document declares the prefix for the namespace already', () => {
		expect(edit([declare('rdfs', _RDFS)])).toBe(PREAMBLE + BODY);
	});

	it('refuses a prefix the document or the action declares for another namespace', () => {
		expect(edit([declare('rdfs', _SKOS)])).toBe('rejected:prefixTaken');
		expect(edit([declare(), declare('skos', EX)])).toBe('rejected:prefixTaken');
	});

	it('refuses prefixes that are not valid and a syntax without prefixes', () => {
		expect(edit([declare('1x')])).toBe('rejected:invalidPrefix');
		expect(edit([declare('a.')])).toBe('rejected:invalidPrefix');
		expect(edit([declare('skos', 'http://example.org/a b')])).toBe('rejected:invalidIri');
		expect(synthesizeDocument(`<${EX}s> <${EX}p> "1" .\n`, [declare()], { syntax: RdfSyntax.NTriples })).toBe('rejected:prefixesNotSupported');
	});
});

describe('PrefixOperations.renamePrefix', () => {
	it('renames the declaration and every prefixed name written with the prefix', () => {
		const body = 'ex:s ex:p ex: , "1"^^ex:t ; rdfs:label "ex:s" .\n';

		expect(synthesizeDocument(body, [{ op: 'renamePrefix', prefix: 'ex', newPrefix: 'my' }])).toBe(`@prefix my: <${EX}> .\n@prefix rdfs: <${_RDFS}> .\n@prefix xsd: <${_XSD}> .\n\nmy:s my:p my: , "1"^^my:t ; rdfs:label "ex:s" .\n`);
	});

	it('renames to and from the empty prefix', () => {
		const renamed = synthesizeDocument(BODY, [{ op: 'renamePrefix', prefix: 'ex', newPrefix: '' }]);

		expect(renamed).toBe(`@prefix : <${EX}> .\n@prefix rdfs: <${_RDFS}> .\n@prefix xsd: <${_XSD}> .\n\n:s :p 1 .\n`);
		expect(synthesizeDocument(':s :p 1 .\n', [{ op: 'renamePrefix', prefix: '', newPrefix: 'ex' }], { preamble: `@prefix : <${EX}> .\n` })).toBe(`@prefix ex: <${EX}> .\nex:s ex:p 1 .\n`);
	});

	it('refuses a new prefix that is declared or not valid, and a prefix that is not declared', () => {
		expect(edit([{ op: 'renamePrefix', prefix: 'ex', newPrefix: 'rdfs' }])).toBe('rejected:prefixTaken');
		expect(edit([{ op: 'renamePrefix', prefix: 'ex', newPrefix: '1x' }])).toBe('rejected:invalidPrefix');
		expect(edit([{ op: 'renamePrefix', prefix: 'skos', newPrefix: 'sk' }])).toBe('rejected:prefixGone');
	});
});

describe('PrefixOperations.removePrefix', () => {
	it('removes the line of a declaration no name is written with', () => {
		expect(edit([{ op: 'removePrefix', prefix: 'rdfs' }])).toBe(`@prefix ex: <${EX}> .\n@prefix xsd: <${_XSD}> .\n\n${BODY}`);
	});

	it('removes the empty line after the only declaration, and a declaration that shares its line', () => {
		expect(synthesizeDocument(`<${EX}s> <${EX}p> 1 .\n`, [{ op: 'removePrefix', prefix: 'dct' }], { preamble: `${DOT}\n\n` })).toBe(`<${EX}s> <${EX}p> 1 .\n`);
		expect(synthesizeDocument(BODY, [{ op: 'removePrefix', prefix: 'dct' }], { preamble: `@prefix ex: <${EX}> . ${DOT}\n` })).toBe(`@prefix ex: <${EX}> .\n${BODY}`);
		expect(synthesizeDocument(BODY, [{ op: 'removePrefix', prefix: 'dct' }], { preamble: `${DOT} @prefix ex: <${EX}> .\n` })).toBe(`@prefix ex: <${EX}> .\n${BODY}`);
	});

	it('refuses a prefix names are written with', () => {
		expect(edit([{ op: 'removePrefix', prefix: 'ex' }])).toBe('rejected:prefixInUse');
		expect(synthesizeDocument('<urn:s> <urn:p> "1"^^xsd:int .\n', [{ op: 'removePrefix', prefix: 'xsd' }])).toBe('rejected:prefixInUse');
	});
});

describe('PrefixOperations.setNamespace', () => {
	const OTHER = 'http://example.org/other/';

	it('replaces the namespace of the declaration, which changes the terms written with the prefix', () => {
		const body = 'ex:s ex:p ex:o , "1"^^ex:t , ( ex:i ) , <http://example.org/kept> .\n';
		const edited = synthesizeDocument(body, [{ op: 'setNamespace', prefix: 'ex', namespace: OTHER }]);

		expect(edited).toBe(`@prefix ex: <${OTHER}> .\n@prefix rdfs: <${_RDFS}> .\n@prefix xsd: <${_XSD}> .\n\n${body}`);
	});

	it('changes nothing for the namespace the prefix is declared for', () => {
		expect(edit([{ op: 'setNamespace', prefix: 'ex', namespace: EX }])).toBe(PREAMBLE + BODY);
	});

	it('refuses a namespace that is not valid and a prefix declared twice', () => {
		expect(edit([{ op: 'setNamespace', prefix: 'ex', namespace: 'a b' }])).toBe('rejected:invalidIri');
		expect(synthesizeDocument(BODY, [{ op: 'setNamespace', prefix: 'ex', namespace: OTHER }], { preamble: `@prefix ex: <${EX}> .\n@prefix ex: <${EX}> .\n` })).toBe('rejected:prefixDeclaredTwice');
	});

	it('expects the statements written with the prefix to change, and no others', () => {
		const plan = synthesizePlan('ex:s rdfs:label "a" ; ex:p 1 .\n', [{ op: 'setNamespace', prefix: 'ex', namespace: OTHER }]);

		expect(plan.expectedChanges.map(change => `${change.delta} ${change.subject.value} ${change.predicate}`)).toEqual([
			`-1 ${EX}s ${_RDFS}label`,
			`1 ${OTHER}s ${_RDFS}label`,
			`-1 ${EX}s ${EX}p`,
			`1 ${OTHER}s ${OTHER}p`
		]);
	});
});

describe('PrefixOperations.movePrefix', () => {
	it('moves the line of a declaration before or after another', () => {
		expect(edit([{ op: 'movePrefix', prefix: 'xsd', target: 'ex', placement: 'before' }])).toBe(`@prefix xsd: <${_XSD}> .\n@prefix ex: <${EX}> .\n@prefix rdfs: <${_RDFS}> .\n\n${BODY}`);
		expect(edit([{ op: 'movePrefix', prefix: 'ex', target: 'rdfs', placement: 'after' }])).toBe(`@prefix rdfs: <${_RDFS}> .\n@prefix ex: <${EX}> .\n@prefix xsd: <${_XSD}> .\n\n${BODY}`);
	});

	it('moves to and from a last line without a line break', () => {
		const preamble = `@prefix ex: <${EX}> .\n${DOT}`;

		expect(synthesizeDocument('', [{ op: 'movePrefix', prefix: 'ex', target: 'dct', placement: 'after' }], { preamble })).toBe(`${DOT}\n@prefix ex: <${EX}> .`);
		expect(synthesizeDocument('', [{ op: 'movePrefix', prefix: 'dct', target: 'ex', placement: 'before' }], { preamble })).toBe(`${DOT}\n@prefix ex: <${EX}> .`);
	});

	it('changes nothing where the declaration is in place already', () => {
		expect(edit([{ op: 'movePrefix', prefix: 'rdfs', target: 'ex', placement: 'after' }])).toBe(PREAMBLE + BODY);
		expect(edit([{ op: 'movePrefix', prefix: 'ex', target: 'rdfs', placement: 'before' }])).toBe(PREAMBLE + BODY);
	});

	it('refuses declarations that share their line', () => {
		expect(synthesizeDocument(BODY, [{ op: 'movePrefix', prefix: 'dct', target: 'ex', placement: 'before' }], { preamble: `@prefix ex: <${EX}> . ${DOT}\n` })).toBe('rejected:notMovable');
	});
});
