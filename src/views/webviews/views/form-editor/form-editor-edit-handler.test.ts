import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import * as vscode from 'vscode';
import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { IDocumentTokenSource } from '@src/services/document/document-token-source.interface';
import { EditableTextDocument, applyWorkspaceEditTo, createEditableTextDocument, createTurtleDocument } from '@src/utilities/mocks/factories';
import { EditRequest, FormEditorEditHandler } from './form-editor-edit-handler';
import { QuadContextCache } from './quad-context-cache';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

const EX = 'http://example.org/';
const PREAMBLE = `@prefix ex: <${EX}> .\n\n`;
const URI = 'file:///workspace/test.ttl';

/**
 * Create the document and its parsed context.
 * @param body The statements, written after the prefix declarations.
 * @param text The whole text, in place of the declarations and the statements.
 */
function setup(body: string, text = PREAMBLE + body): { document: EditableTextDocument; context: TurtleDocument } {
	const document = createEditableTextDocument(text, { uri: URI });
	const context = createTurtleDocument(URI, RdfSyntax.Turtle);

	context.parse(document.getText());

	return { document, context };
}

/**
 * Make the workspace apply the edits to the document.
 */
function applyEditsTo(document: EditableTextDocument): void {
	vi.spyOn(vscode.workspace, 'applyEdit').mockImplementation(async edit => applyWorkspaceEditTo(edit, document));
}

/**
 * Build a request making a literal the one value of `ex:s ex:p`.
 */
function setValueRequest(baseVersion: number, value: string): EditRequest {
	return {
		editId: 'e1',
		baseVersion,
		operations: [{ op: 'setValues', subject: RdfDataFactory.namedNode(`${EX}s`), predicate: `${EX}p`, values: [{ kind: 'term', term: RdfDataFactory.literal(value) }] }]
	};
}

/**
 * Build a workspace edit replacing the first occurrence of a text in the document, as a rename does.
 * @param document The document.
 * @param text The text replaced.
 * @param newText The text that replaces it.
 * @returns The edit.
 */
function replaceEdit(document: EditableTextDocument, text: string, newText: string): vscode.WorkspaceEdit {
	const start = document.getText().indexOf(text);
	const edit = new vscode.WorkspaceEdit();

	edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(start + text.length)), newText);

	return edit;
}

describe('FormEditorEditHandler', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('applies a verified edit and re-parses the document right away', async () => {
		const { document, context } = setup('ex:s ex:p "old" .\n');

		applyEditsTo(document);

		const outcome = await new FormEditorEditHandler().handle(setValueRequest(1, 'new'), { document, context });

		expect(outcome).toEqual({ ok: true, version: 2 });
		expect(document.getText()).toBe(`${PREAMBLE}ex:s ex:p "new" .\n`);
		expect(context.getParseResult(document.getText())).toBeDefined();
	});

	it('applies an edit of the same version along with the request, as one workspace edit and so one undo step', async () => {
		const { document, context } = setup('ex:s ex:p "old" .\n');
		const applyEdit = vi.spyOn(vscode.workspace, 'applyEdit').mockImplementation(async edit => applyWorkspaceEditTo(edit, document));

		const outcome = await new FormEditorEditHandler().handle(setValueRequest(1, 'new'), { document, context }, replaceEdit(document, 'ex:s', 'ex:t'));

		expect(outcome).toEqual({ ok: true, version: 2, joined: true });
		expect(applyEdit).toHaveBeenCalledOnce();
		expect(document.getText()).toBe(`${PREAMBLE}ex:t ex:p "new" .\n`);
	});

	it('applies the request alone where the edit to go along with it touches the text the request changes', async () => {
		const { document, context } = setup('ex:s ex:p "old" .\n');

		applyEditsTo(document);

		const outcome = await new FormEditorEditHandler().handle(setValueRequest(1, 'new'), { document, context }, replaceEdit(document, 'ex:p "old"', 'ex:p "other"'));

		expect(outcome).toEqual({ ok: true, version: 2 });
		expect(document.getText()).toBe(`${PREAMBLE}ex:s ex:p "new" .\n`);
	});

	it('reads the statements from the quad contexts the snapshot was built from', async () => {
		const { document, context } = setup('ex:s ex:p "old" .\n');
		const quadContexts = new QuadContextCache();

		applyEditsTo(document);
		quadContexts.get(context);

		const getQuadContexts = vi.spyOn(context, 'getQuadContexts');

		expect(await new FormEditorEditHandler().handle(setValueRequest(1, 'new'), { document, context, quadContexts })).toEqual({ ok: true, version: 2 });
		expect(getQuadContexts).not.toHaveBeenCalled();
	});

	it('rejects a request built against an older version of the document', async () => {
		const { document, context } = setup('ex:s ex:p "old" .\n');

		const outcome = await new FormEditorEditHandler().handle(setValueRequest(0, 'new'), { document, context });

		expect(outcome).toEqual({ ok: false, problem: { kind: 'staleVersion' }, detail: expect.any(String) });
		expect(document.getText()).toContain('"old"');
	});

	it('refuses a document whose text does not parse, and a template', async () => {
		const handler = new FormEditorEditHandler();
		const broken = setup('ex:s ex:p "old"\n');
		const template = setup('', `---\n---\n${PREAMBLE}ex:s ex:p "old" .\n`);

		expect(await handler.handle(setValueRequest(1, 'new'), broken)).toMatchObject({ ok: false, problem: { kind: 'syntaxErrors' } });
		expect(await handler.handle(setValueRequest(1, 'new'), template)).toMatchObject({ ok: false, problem: { kind: 'readOnly' } });
	});

	it('edits a document that parses, whatever error diagnostics it has', async () => {
		const { document, context } = setup('ex:s ex:p "old" .\n');

		applyEditsTo(document);
		vi.spyOn(vscode.languages, 'getDiagnostics').mockReturnValue([new vscode.Diagnostic(new vscode.Range(0, 0, 0, 1), 'A lint finding', vscode.DiagnosticSeverity.Error)] as unknown as ReturnType<typeof vscode.languages.getDiagnostics>);

		expect(await new FormEditorEditHandler().handle(setValueRequest(1, 'new'), { document, context })).toEqual({ ok: true, version: 2 });
	});

	it('re-parses stale tokens before synthesizing, so the edit targets the current text', async () => {
		const { document, context } = setup('ex:s ex:p "old" .\n');

		applyEditsTo(document);

		// The user typed in a split text editor and the debounced parse has not run yet.
		document.setText(`${PREAMBLE}# note\nex:s ex:p "old" .\n`);

		const outcome = await new FormEditorEditHandler().handle(setValueRequest(2, 'new'), { document, context });

		expect(outcome).toMatchObject({ ok: true });
		expect(document.getText()).toBe(`${PREAMBLE}# note\nex:s ex:p "new" .\n`);
	});

	it('delivers the parse of the edited text through the token source, without parsing it again', async () => {
		const { document, context } = setup('ex:s ex:p "old" .\n');
		const delivered: { uri: string; tokens: unknown }[] = [];
		const tokenSource = {
			deliverTokens: (uri: string, tokens: unknown) => delivered.push({ uri, tokens })
		} as unknown as IDocumentTokenSource;

		applyEditsTo(document);

		const parse = vi.spyOn(context, 'parse');

		await new FormEditorEditHandler().handle(setValueRequest(1, 'new'), { document, context, tokenSource });

		expect(delivered).toEqual([{ uri: URI, tokens: context.tokens }]);
		expect(parse).not.toHaveBeenCalled();
		expect(context.getParseResult(document.getText())).toBeDefined();
	});

	it('takes over the quad contexts of the verification, read from the tokens of the document and naming its blank nodes as its parse does', async () => {
		const { document, context } = setup('ex:s ex:p "old" ;\n\tex:q [ ex:r "inner" ] .\n');
		const quadContexts = new QuadContextCache();

		applyEditsTo(document);
		quadContexts.get(context);

		expect(await new FormEditorEditHandler().handle(setValueRequest(1, 'new'), { document, context, quadContexts })).toEqual({ ok: true, version: 2 });

		const getQuadContexts = vi.spyOn(context, 'getQuadContexts');
		const adopted = quadContexts.get(context);

		expect(getQuadContexts).not.toHaveBeenCalled();
		expect(adopted.every(quad => context.tokens.includes(quad.subjectToken))).toBe(true);

		getQuadContexts.mockRestore();
		context.parse(document.getText());

		expect(adopted.map(quad => [quad.subject.value, quad.predicate.value, quad.object.value])).toEqual(context.getQuadContexts().map(quad => [quad.subject.value, quad.predicate.value, quad.object.value]));
	});

	it('leaves the document alone when the synthesis rejects the request', async () => {
		const { document, context } = setup('ex:s ex:p "old" .\n');
		const spy = vi.spyOn(vscode.workspace, 'applyEdit');
		const request: EditRequest = {
			editId: 'e2',
			baseVersion: 1,
			operations: [{ op: 'setValues', subject: RdfDataFactory.namedNode(`${EX}s`), predicate: `${EX}p`, values: [] }]
		};

		const outcome = await new FormEditorEditHandler().handle(request, { document, context });

		expect(outcome).toMatchObject({ ok: false, problem: { kind: 'lastStatements' } });
		expect(spy).not.toHaveBeenCalled();
		expect(document.version).toBe(1);
	});

	it('tells what kept VS Code from applying an edit, for the log', async () => {
		const { document, context } = setup('ex:s ex:p "old" .\n');

		vi.spyOn(vscode.workspace, 'applyEdit').mockResolvedValue(false);

		const outcome = await new FormEditorEditHandler().handle(setValueRequest(1, 'new'), { document, context });

		expect(outcome).toEqual({ ok: false, problem: { kind: 'notApplied' }, detail: 'VS Code did not apply the edit.' });
	});
});
