import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { EX, SynthesisFixtureOptions, createSynthesisInput, synthesizeEdit } from '@src/utilities/mocks/edit-synthesis-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

const subject = RdfDataFactory.namedNode(`${EX}s`);

/**
 * Move the statement of `ex:<predicate>` of `ex:s` next to the one of `ex:<target>`.
 * @param body The statements of the document.
 * @param predicate The local name of the predicate that moves.
 * @param placement Whether it moves before or after the target.
 * @param target The local name of the predicate it moves next to.
 * @param options How the document is written.
 * @returns The edited body, or the rejection.
 */
function move(body: string, predicate: string, placement: 'before' | 'after', target: string, options: SynthesisFixtureOptions = {}): string {
	return synthesizeEdit(body, [{ op: 'moveProperty', subject, predicate: `${EX}${predicate}`, target: `${EX}${target}`, placement }], options);
}

describe('PropertyOperations.moveProperty', () => {
	const lines = `ex:s ex:a 1 ;\n    ex:b 2 ;\n    ex:c 3 .\n`;

	it('moves a statement up and down, keeping the separators and the line breaks in place', () => {
		expect(move(lines, 'c', 'before', 'a')).toBe(`ex:s ex:c 3 ;\n    ex:a 1 ;\n    ex:b 2 .\n`);
		expect(move(lines, 'a', 'after', 'c')).toBe(`ex:s ex:b 2 ;\n    ex:c 3 ;\n    ex:a 1 .\n`);
		expect(move(lines, 'b', 'before', 'a')).toBe(`ex:s ex:b 2 ;\n    ex:a 1 ;\n    ex:c 3 .\n`);
		expect(move(lines, 'b', 'after', 'c')).toBe(`ex:s ex:a 1 ;\n    ex:c 3 ;\n    ex:b 2 .\n`);
	});

	it('refuses to move a predicate the subject does not write, or next to one, as of a row of inferred values only', () => {
		expect(move(lines, 'x', 'before', 'a')).toBe('rejected:predicateGone');
		expect(move(lines, 'a', 'after', 'x')).toBe('rejected:predicateGone');
	});

	it('changes nothing where the statement already stands there', () => {
		expect(move(lines, 'a', 'before', 'b')).toBe(lines);
		expect(move(lines, 'b', 'after', 'a')).toBe(lines);
		expect(move(lines, 'b', 'before', 'b')).toBe(lines);
	});

	it('moves the statement with its objects, nested blank nodes and lists as they are written', () => {
		const body = `ex:s ex:a 1, 2 ;\n    ex:b [\n        ex:x ex:y\n    ] ;\n    ex:c ( 1 2 ) .\n`;

		expect(move(body, 'c', 'before', 'a')).toBe(`ex:s ex:c ( 1 2 ) ;\n    ex:a 1, 2 ;\n    ex:b [\n        ex:x ex:y\n    ] .\n`);
	});

	it('moves the comments written above a statement and the one ending its line with it', () => {
		const body = `ex:s ex:a 1 ; # one\n    # about b\n    ex:b 2 ;\n    ex:c 3 . # three\n`;

		expect(move(body, 'b', 'before', 'a')).toBe(`ex:s # about b\n    ex:b 2 ;\n    ex:a 1 ; # one\n    ex:c 3 . # three\n`);
		expect(move(body, 'a', 'after', 'c')).toBe(`ex:s # about b\n    ex:b 2 ;\n    ex:c 3 ; # three\n    ex:a 1 . # one\n`);
	});

	it('ends the line after a comment that moves onto a line other statements follow', () => {
		const body = `ex:s ex:a 1 ; # one\n    ex:b 2 ; ex:c 3 .\n`;

		expect(move(body, 'a', 'after', 'b')).toBe(`ex:s ex:b 2 ;\n    ex:a 1 ; # one\n    ex:c 3 .\n`);
	});

	it('moves a statement within a nested blank node', () => {
		const body = `ex:s ex:p [ ex:a 1 ; ex:b 2 ] .\n`;
		const nested = RdfDataFactory.blankNode(createSynthesisInput(body).quadContexts.find(quad => quad.predicate.value === `${EX}a`)!.subject.value);

		expect(synthesizeEdit(body, [{ op: 'moveProperty', subject: nested, predicate: `${EX}b`, target: `${EX}a`, placement: 'before' }])).toBe(`ex:s ex:p [ ex:b 2 ; ex:a 1 ] .\n`);
		expect(synthesizeEdit(`ex:s ex:p [ ex:a 1 ; # one\n    ex:b 2 ] .\n`, [{ op: 'moveProperty', subject: nested, predicate: `${EX}a`, target: `${EX}b`, placement: 'after' }])).toBe(`ex:s ex:p [ ex:b 2 ;\n    ex:a 1 # one\n] .\n`);
	});

	it('rejects a move between statements written in separate blocks or graphs', () => {
		expect(move(`ex:s ex:a 1 .\nex:s ex:b 2 .\n`, 'b', 'before', 'a')).toBe('rejected:separateBlocks');
		expect(move(`ex:s ex:a 1 ; ex:b 2 ; ex:a 3 .\n`, 'b', 'before', 'a')).toBe('rejected:separateBlocks');
		expect(move(`<${EX}s> <${EX}a> "1" .\n<${EX}s> <${EX}b> "2" .\n`, 'b', 'before', 'a', { syntax: RdfSyntax.NTriples })).toBe('rejected:separateBlocks');
	});

	it('rejects a move of a predicate the subject does not carry', () => {
		expect(move(lines, 'z', 'before', 'a')).toBe('rejected:predicateGone');
		expect(move(lines, 'a', 'before', 'z')).toBe('rejected:predicateGone');
	});
});

describe('PropertyOperations.moveValue', () => {
	/**
	 * Move the value of `ex:p` of `ex:s` written where one text stands next to the one where another
	 * stands.
	 * @param body The statements of the document.
	 * @param value Text the value that moves starts with.
	 * @param placement Whether it moves before or after the other value.
	 * @param target Text the other value starts with.
	 * @returns The edited body, or the rejection.
	 */
	function moveValue(body: string, value: string, placement: 'before' | 'after', target: string): string {
		const text = createSynthesisInput(body).text;

		return synthesizeEdit(body, [{ op: 'moveValue', subject, predicate: `${EX}p`, anchor: text.indexOf(value), target: text.indexOf(target), placement }]);
	}

	const statements = `ex:s ex:a 1 ;\n\n    # first\n    ex:p [ ex:n 1 ] ;\n\n    # second\n    ex:p [ ex:n 2 ] .\n`;

	it('moves a value written in a statement of its own with the statement and the comments above it', () => {
		expect(moveValue(statements, '[ ex:n 2', 'before', '[ ex:n 1')).toBe(`ex:s ex:a 1 ;\n\n    # second\n    ex:p [ ex:n 2 ] ;\n\n    # first\n    ex:p [ ex:n 1 ] .\n`);
		expect(moveValue(statements, '[ ex:n 1', 'after', '[ ex:n 2')).toBe(`ex:s ex:a 1 ;\n\n    # second\n    ex:p [ ex:n 2 ] ;\n\n    # first\n    ex:p [ ex:n 1 ] .\n`);
	});

	it('changes the order of the values of one statement', () => {
		expect(moveValue(`ex:s ex:p ex:x, ex:y, ex:z .\n`, 'ex:z', 'before', 'ex:x')).toBe(`ex:s ex:p ex:z, ex:x, ex:y .\n`);
	});

	it('refuses to move a value out of a statement it shares with others', () => {
		expect(moveValue(`ex:s ex:p ex:x, ex:y ;\n    ex:p ex:z .\n`, 'ex:x', 'after', 'ex:z')).toBe('rejected:separateStatements');
	});

	it('moves the values of one statement with the comments above them', () => {
		const commented = `ex:s ex:p\n        # about x\n        ex:x,\n        # about y\n        ex:y,\n        ex:z .\n`;

		expect(moveValue(commented, 'ex:y', 'before', 'ex:x')).toBe(`ex:s ex:p\n        # about y\n        ex:y,\n        # about x\n        ex:x,\n        ex:z .\n`);
		expect(moveValue(commented, 'ex:z', 'before', 'ex:x')).toBe(`ex:s ex:p\n        ex:z,\n        # about x\n        ex:x,\n        # about y\n        ex:y .\n`);
	});

	it('breaks the line after the predicate for a value whose comment comes first, and writes the values one per line', () => {
		expect(moveValue(`ex:s ex:p ex:x,\n    # about y\n    ex:y .\n`, 'ex:y', 'before', 'ex:x')).toBe(`ex:s ex:p\n    # about y\n    ex:y,\n    ex:x .\n`);
	});

	it('refuses to reorder values with a comment at the end of the line of a value that is not the last', () => {
		expect(moveValue(`ex:s ex:p ex:x, # after x\n    ex:y .\n`, 'ex:y', 'before', 'ex:x')).toBe('rejected:commentsBetweenValues');
	});
});
