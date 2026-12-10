import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import { EX, synthesizeEdit } from '@src/utilities/mocks/edit-synthesis-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { EditOperation } from '../edit-operation';

/**
 * A resource of the example namespace.
 * @param name The local name.
 * @returns The resource.
 */
function iri(name: string) {
	return RdfDataFactory.namedNode(`${EX}${name}`);
}

/**
 * The document the tests edit: two resources with comments above them, a third one without, and a
 * comment closing the document.
 */
const BODY = `# about a
ex:a ex:p 1 .

# about b, first run

# about b, second run
ex:b ex:p 2 . # after b

ex:c ex:p 3 .

# closing
`;

/**
 * Edit the document with one operation.
 * @param operation The operation.
 * @param body The statements of the document.
 * @returns The edited body, or the rejection.
 */
function edit(operation: EditOperation, body = BODY): string {
	return synthesizeEdit(body, [operation]);
}

describe('BlockMoveOperations', () => {
	describe('moveResource', () => {
		it('changes places with the resource before it, each with the comments above it', () => {
			expect(edit({ op: 'moveResource', subject: iri('b'), direction: 'up' })).toBe(`# about b, first run

# about b, second run
ex:b ex:p 2 . # after b

# about a
ex:a ex:p 1 .

ex:c ex:p 3 .

# closing
`);
		});

		it('changes places with the resource after it, keeping the comments closing the document at the end', () => {
			expect(edit({ op: 'moveResource', subject: iri('b'), direction: 'down' })).toBe(`# about a
ex:a ex:p 1 .

ex:c ex:p 3 .

# about b, first run

# about b, second run
ex:b ex:p 2 . # after b

# closing
`);
		});

		it('refuses to move past the first or the last resource, a resource described in two blocks, and one not described', () => {
			expect(edit({ op: 'moveResource', subject: iri('a'), direction: 'up' })).toBe('rejected:notMovable');
			expect(edit({ op: 'moveResource', subject: iri('c'), direction: 'down' })).toBe('rejected:notMovable');
			expect(edit({ op: 'moveResource', subject: iri('a'), direction: 'down' }, 'ex:a ex:p 1 .\n\nex:b ex:p 2 .\n\nex:a ex:q 3 .\n')).toBe('rejected:notMovable');
			expect(edit({ op: 'moveResource', subject: iri('z'), direction: 'up' })).toBe('rejected:resourceGone');
		});
	});

	describe('moveResourceTo', () => {
		it('moves a resource with the comments above it before another resource, above the comments over that one', () => {
			expect(edit({ op: 'moveResourceTo', subject: iri('c'), before: iri('a') })).toBe(`ex:c ex:p 3 .

# about a
ex:a ex:p 1 .

# about b, first run

# about b, second run
ex:b ex:p 2 . # after b

# closing
`);
		});

		it('moves a resource between the runs of comments above another, and to the end of the document', () => {
			expect(edit({ op: 'moveResourceTo', subject: iri('a'), before: iri('b'), run: 1 })).toBe(`# about b, first run

# about a
ex:a ex:p 1 .

# about b, second run
ex:b ex:p 2 . # after b

ex:c ex:p 3 .

# closing
`);
			expect(edit({ op: 'moveResourceTo', subject: iri('a') })).toBe(`# about b, first run

# about b, second run
ex:b ex:p 2 . # after b

ex:c ex:p 3 .

# closing

# about a
ex:a ex:p 1 .
`);
		});

		it('moves the last resource of a document up, which then ends where the resource before it ends', () => {
			expect(edit({ op: 'moveResourceTo', subject: iri('b'), before: iri('a') }, 'ex:a ex:p 1 .\n\nex:b ex:p 2 .\n')).toBe('ex:b ex:p 2 .\n\nex:a ex:p 1 .\n');
		});

		it('refuses a place right before or after the resource or among its comments, a resource described in two blocks, and one not described', () => {
			expect(edit({ op: 'moveResourceTo', subject: iri('b'), before: iri('b') })).toBe('rejected:notMovable');
			expect(edit({ op: 'moveResourceTo', subject: iri('b'), before: iri('b'), run: 1 })).toBe('rejected:notMovable');
			expect(edit({ op: 'moveResourceTo', subject: iri('a'), before: iri('b') })).toBe('rejected:notMovable');
			expect(edit({ op: 'moveResourceTo', subject: iri('c') }, 'ex:a ex:p 1 .\n\nex:c ex:p 3 .\n')).toBe('rejected:notMovable');
			expect(edit({ op: 'moveResourceTo', subject: iri('a'), before: iri('b') }, 'ex:a ex:p 1 .\n\nex:b ex:p 2 .\n\nex:a ex:q 3 .\n')).toBe('rejected:notMovable');
			expect(edit({ op: 'moveResourceTo', subject: iri('z'), before: iri('a') })).toBe('rejected:resourceGone');
		});
	});

	describe('moveComment', () => {
		it('changes places with the run above it, and with the statements of the resource before it', () => {
			expect(edit({ op: 'moveComment', at: { kind: 'resource', subject: iri('b'), run: 1 }, direction: 'up' })).toBe(BODY.replace('# about b, first run\n\n# about b, second run', '# about b, second run\n\n# about b, first run'));
			expect(edit({ op: 'moveComment', at: { kind: 'resource', subject: iri('b'), run: 0 }, direction: 'up' })).toBe(BODY.replace('ex:a ex:p 1 .\n\n# about b, first run', '# about b, first run\n\nex:a ex:p 1 .'));
		});

		it('moves a run closing the document above the statements of the last resource', () => {
			expect(edit({ op: 'moveComment', at: { kind: 'document', run: 0 }, direction: 'up' })).toBe(BODY.replace('ex:c ex:p 3 .\n\n# closing', '# closing\n\nex:c ex:p 3 .'));
		});

		it('refuses to move past the start or the end of the document, and a run that is not written', () => {
			expect(edit({ op: 'moveComment', at: { kind: 'resource', subject: iri('a'), run: 0 }, direction: 'up' })).toBe('rejected:notMovable');
			expect(edit({ op: 'moveComment', at: { kind: 'document', run: 0 }, direction: 'down' })).toBe('rejected:notMovable');
			expect(edit({ op: 'moveComment', at: { kind: 'resource', subject: iri('c'), run: 0 }, direction: 'up' })).toBe('rejected:commentGone');
		});
	});
});
