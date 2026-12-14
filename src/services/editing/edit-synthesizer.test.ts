import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { createSynthesisInput, EX, synthesizeEdit } from '@src/utilities/mocks/edit-synthesis-fixtures';
import { EditOperation } from './edit-operation';
import { EditVerifier } from './edit-verifier';
import { SynthesisInput } from './synthesis-context';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

/**
 * Build the synthesis input of a Turtle body.
 */
function inputOf(body: string, style: Partial<SynthesisInput['style']> = {}): SynthesisInput {
	return createSynthesisInput(body, { style });
}

/**
 * Synthesize and verify operations on a Turtle body, or one in another syntax, returning the
 * edited body or the rejection reason.
 */
function edit(body: string, operations: EditOperation[], style?: Partial<SynthesisInput['style']>, syntax?: RdfSyntax): string {
	return synthesizeEdit(body, operations, { style, syntax });
}

const subject = RdfDataFactory.namedNode(`${EX}s`);

const iri = (name: string) => RdfDataFactory.namedNode(`${EX}${name}`);


describe('EditSynthesizer', () => {
	describe('setValues without values', () => {
		it('removes every group of the predicate with its values', () => {
			const body = `ex:s ex:p ex:a, ex:b ;\n    ex:q ex:c ;\n    ex:p ex:d .\n`;

			expect(edit(body, [{ op: 'setValues', subject, predicate: `${EX}p`, values: [] }])).toBe(`ex:s ex:q ex:c .\n`);
		});

		it('removes neighbouring groups as one range', () => {
			const body = `ex:s ex:q ex:c ;\n    ex:p ex:a ;\n    ex:p ex:b ;\n    ex:r ex:d .\n`;

			expect(edit(body, [{ op: 'setValues', subject, predicate: `${EX}p`, values: [] }])).toBe(`ex:s ex:q ex:c ;\n    ex:r ex:d .\n`);
		});

		it('takes nested nodes along with the removed values', () => {
			expect(edit(`ex:s ex:q ex:c ;\n    ex:p [ ex:r "x" ] .\n`, [{ op: 'setValues', subject, predicate: `${EX}p`, values: [] }])).toBe(`ex:s ex:q ex:c .\n`);
		});

		it('refuses to remove the only predicate of a resource', () => {
			expect(edit(`ex:s ex:p ex:a, ex:b .\n`, [{ op: 'setValues', subject, predicate: `${EX}p`, values: [] }])).toBe('rejected:lastStatements');
		});
	});

	describe('removeResource', () => {
		it('removes every block of a resource with the comments directly above it, and leaves the statements that refer to it', () => {
			const body = `ex:a ex:p ex:s .\n\n# about s\nex:s ex:p ex:b ;\n    ex:q [ ex:r "x" ] .\n\nex:c ex:p ex:d .\n\nex:s ex:t ex:e .\n`;

			expect(edit(body, [{ op: 'removeResource', subject }])).toBe(`ex:a ex:p ex:s .\n\nex:c ex:p ex:d .\n`);
		});

		it('refuses a resource the document does not describe', () => {
			expect(edit(`ex:a ex:p ex:s .\n`, [{ op: 'removeResource', subject }])).toBe('rejected:resourceGone');
		});
	});

	describe('addResource', () => {
		const resource = iri('new');

		it('describes a resource by its types at the end of the document, a blank line after what is there', () => {
			expect(edit(`ex:a ex:p ex:b .\n`, [{ op: 'addResource', subject: resource, types: [iri('C'), iri('D')] }])).toBe(`ex:a ex:p ex:b .\n\nex:new a ex:C, ex:D .\n`);
		});

		it('describes a resource above another, above the comments over it', () => {
			const body = `ex:a ex:p ex:b .\n\n# about s\nex:s ex:p ex:c .\n`;

			expect(edit(body, [{ op: 'addResource', subject: resource, types: [iri('C')], before: subject }])).toBe(`ex:a ex:p ex:b .\n\nex:new a ex:C .\n\n# about s\nex:s ex:p ex:c .\n`);
			expect(edit(`ex:s ex:p ex:c .\n`, [{ op: 'addResource', subject: resource, types: [iri('C')], before: subject }])).toBe(`ex:new a ex:C .\n\nex:s ex:p ex:c .\n`);
		});

		it('describes a resource between the runs of comments over another, or below them', () => {
			const body = `# first\n\n# second\nex:s ex:p ex:c .\n`;

			expect(edit(body, [{ op: 'addResource', subject: resource, types: [iri('C')], before: subject, run: 1 }])).toBe(`# first\n\nex:new a ex:C .\n\n# second\nex:s ex:p ex:c .\n`);
			expect(edit(body, [{ op: 'addResource', subject: resource, types: [iri('C')], before: subject, run: 2 }])).toBe(`# first\n\n# second\n\nex:new a ex:C .\n\nex:s ex:p ex:c .\n`);
		});

		it('describes a resource above another in the graph that holds it', () => {
			const body = `ex:g {\n    ex:s ex:p ex:c .\n}\n`;
			const result = edit(body, [{ op: 'addResource', subject: resource, types: [iri('C')], before: subject }], undefined, RdfSyntax.TriG);

			expect(result).toBe(`ex:g {\n    ex:new a ex:C .\n\n    ex:s ex:p ex:c .\n}\n`);
		});

		it('refuses a resource the document describes, one without types, and a place that is gone', () => {
			expect(edit(`ex:new ex:p ex:c .\n`, [{ op: 'addResource', subject: resource, types: [iri('C')] }])).toBe('rejected:resourceTaken');
			expect(edit(`ex:a ex:p ex:c .\n`, [{ op: 'addResource', subject: resource, types: [] }])).toBe('rejected:resourceWithoutTypes');
			expect(edit(`ex:a ex:p ex:c .\n`, [{ op: 'addResource', subject: resource, types: [iri('C')], before: subject }])).toBe('rejected:resourceGone');
		});
	});

	describe('pasteResources', () => {
		it('writes pasted Turtle as it is, at the end of the document or above another resource, with the prefixes of the document', () => {
			const pasted = `ex:new a ex:C ;\n    ex:p [ ex:q ex:d ] .`;

			expect(edit(`ex:a ex:p ex:b .\n`, [{ op: 'pasteResources', text: `${pasted}\n` }])).toBe(`ex:a ex:p ex:b .\n\n${pasted}\n`);
			expect(edit(`# about s\nex:s ex:p ex:c .\n`, [{ op: 'pasteResources', text: pasted, before: subject }])).toBe(`${pasted}\n\n# about s\nex:s ex:p ex:c .\n`);
		});

		it('writes pasted Turtle above another resource in the graph that holds it', () => {
			const body = `ex:g {\n    ex:s ex:p ex:c .\n}\n`;
			const result = edit(body, [{ op: 'pasteResources', text: 'ex:new a ex:C .', before: subject }], undefined, RdfSyntax.TriG);

			expect(result).not.toMatch(/^(rejected|unverified):/);
			expect(result).toContain('ex:new a ex:C .');
		});

		it('refuses text that states nothing in Turtle', () => {
			expect(edit(`ex:a ex:p ex:b .\n`, [{ op: 'pasteResources', text: 'not turtle' }])).toBe('rejected:unreadablePaste');
			expect(edit(`ex:a ex:p ex:b .\n`, [{ op: 'pasteResources', text: 'other:x ex:p ex:b .' }])).toBe('rejected:unreadablePaste');
		});
	});

	describe('several operations', () => {
		it('applies independent operations in one plan', () => {
			const body = `ex:s ex:p ex:a ;\n    ex:q ex:b .\n`;

			expect(edit(body, [
				{ op: 'setValues', subject, predicate: `${EX}p`, values: [{ kind: 'term', term: iri('x') }] },
				{ op: 'setValues', subject, predicate: `${EX}q`, values: [{ kind: 'term', term: iri('y') }] }
			])).toBe(`ex:s ex:p ex:x ;\n    ex:q ex:y .\n`);
		});

		it('rejects operations that touch the same text', () => {
			expect(edit(`ex:s ex:p ex:a .\n`, [
				{ op: 'setValues', subject, predicate: `${EX}p`, values: [{ kind: 'term', term: iri('x') }] },
				{ op: 'setValues', subject, predicate: `${EX}p`, values: [{ kind: 'term', term: iri('y') }] }
			])).toBe('rejected:overlappingEdits');
		});

	});
});

describe('EditVerifier', () => {
	it('rejects an edit that breaks the syntax', () => {
		const input = inputOf(`ex:s ex:p ex:a .\n`);
		const period = input.text.lastIndexOf('.');
		const result = new EditVerifier(input).verify({ edits: [{ start: period, end: period + 1, newText: '' }], expectedChanges: [] });

		expect(result.ok).toBe(false);
	});

	it('rejects an edit that changes more statements than planned', () => {
		const input = inputOf(`ex:s ex:p ex:a .\n`);
		const result = new EditVerifier(input).verify({
			edits: [{ start: input.text.length, end: input.text.length, newText: 'ex:s ex:q ex:b .\n' }],
			expectedChanges: []
		});

		expect(result.ok).toBe(false);
	});

	it('rejects an edit that replaces a statement it does not name by another one', () => {
		const input = inputOf(`ex:s ex:p ex:a .\nex:s ex:q ex:b .\n`);
		const start = input.text.indexOf('ex:b');
		const result = new EditVerifier(input).verify({
			edits: [{ start, end: start + 4, newText: 'ex:c' }],
			expectedChanges: []
		});

		expect(result).toMatchObject({ ok: false, message: expect.stringContaining(`<${EX}q>`) });
	});

	it('rejects an edit that moves a statement to another graph', () => {
		const input = createSynthesisInput(`ex:g { ex:s ex:p ex:a . }\n`, { syntax: RdfSyntax.TriG });
		const start = input.text.indexOf('ex:g');
		const result = new EditVerifier(input).verify({
			edits: [{ start, end: start + 4, newText: 'ex:h' }],
			expectedChanges: []
		});

		expect(result.ok).toBe(false);
	});

	it('rejects an edit that writes a statement into another graph than it names', () => {
		const input = createSynthesisInput(`ex:g { ex:s ex:p ex:a . }\n`, { syntax: RdfSyntax.TriG });
		const start = input.text.indexOf('ex:a');
		const edit = { start: start + 4, end: start + 4, newText: ', ex:b' };
		const added = { subject, predicate: `${EX}p`, object: iri('b'), delta: 1 };

		expect(new EditVerifier(input).verify({ edits: [edit], expectedChanges: [{ ...added, graph: RdfDataFactory.defaultGraph() }] }).ok).toBe(false);
		expect(new EditVerifier(input).verify({ edits: [edit], expectedChanges: [{ ...added, graph: RdfDataFactory.namedNode(`${EX}g`) }] }).ok).toBe(true);
	});

	it('accepts an edit that changes exactly the statements it names', () => {
		const input = inputOf(`ex:s ex:p ex:a .\n`);
		const start = input.text.indexOf('ex:a');
		const result = new EditVerifier(input).verify({
			edits: [{ start, end: start + 4, newText: 'ex:b' }],
			expectedChanges: [{ subject, predicate: `${EX}p`, object: iri('a'), graph: RdfDataFactory.defaultGraph(), delta: -1 }, { subject, predicate: `${EX}p`, object: iri('b'), graph: RdfDataFactory.defaultGraph(), delta: 1 }]
		});

		expect(result.ok).toBe(true);
	});

	it('rejects an edit whose expected statement does not appear', () => {
		const input = inputOf(`ex:s ex:p ex:a .\n`);
		const result = new EditVerifier(input).verify({
			edits: [{ start: input.text.length, end: input.text.length, newText: 'ex:s ex:q ex:b .\n' }],
			expectedChanges: [{ subject, predicate: `${EX}q`, object: iri('c'), graph: RdfDataFactory.defaultGraph(), delta: 1 }]
		});

		expect(result.ok).toBe(false);
	});
});
