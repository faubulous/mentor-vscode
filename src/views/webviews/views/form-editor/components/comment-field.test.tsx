// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { TEST_NAMESPACES, TEST_SUBJECT, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { renderWebview, runCommand } from '@src/utilities/mocks/webview-test-utils';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ResourceCardBodyData } from '../form-editor-model';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { CommentBlock } from './comment-block';
import { getCommentEditingLabel } from './comment-field';
import { StatementList } from './statement-list';

vi.mock('@src/views/webviews/views/form-editor/components/markdown-editor', () => import('@src/utilities/mocks/markdown-editor-stub'));

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * The context of a form that can write its document, through a controller over a recording host.
 */
function editableContext() {
	const host = createEditingHostStub();
	const context: FormEditorContextValue = { readOnly: false, editing: new EditingController(host), namespaces: NAMESPACES, languageTags: {}, resources: [] };

	return { host, context };
}

/**
 * Render the statements of a resource in a form that can write them.
 * @param cardBody The statements.
 * @param others The statements of the blank nodes they hold.
 */
function renderList(cardBody: ResourceCardBodyData, others: ResourceCardBodyData[] = []) {
	const { host, context } = editableContext();
	const dataService = createResourceDataServiceStub([cardBody, ...others]);

	renderWebview(
		<FormEditorContext.Provider value={context}>
			<StatementList cardBody={cardBody} dataService={dataService} depth={0} visited={[cardBody.subject]} />
		</FormEditorContext.Provider>
	);

	return { host };
}

/**
 * Type a text into a comment field and leave it.
 * @param field The text area of the field.
 * @param text The text.
 */
async function write(field: HTMLElement, text: string): Promise<void> {
	const input = field instanceof HTMLTextAreaElement ? field : await open(field);

	await act(async () => {
		fireEvent.change(input, { target: { value: text } });
		fireEvent.blur(input);
	});
}

/**
 * Open a rendered comment for editing, as a click does.
 * @param rendered The rendered comment.
 * @returns The text of the comment, which a text area stands in for in jsdom.
 */
async function open(rendered: HTMLElement): Promise<HTMLTextAreaElement> {
	const field = rendered.closest('.comment-field')!;

	await act(async () => {
		fireEvent.click(rendered);
	});

	return field.querySelector('textarea')!;
}

describe('CommentField', () => {
	it('writes a comment between the cards in place, a line per line of its text, and shows the lines of a paragraph joined', async () => {
		const { host, context } = editableContext();
		const block = { kind: 'comment' as const, id: 'comment', lines: ['About the file'], anchor: { kind: 'resource' as const, subject: TEST_SUBJECT, run: 0 }, subject: TEST_SUBJECT };

		renderWebview(<FormEditorContext.Provider value={context}><CommentBlock block={block} version={1} /></FormEditorContext.Provider>);

		const rendered = screen.getByRole('group', { name: 'Comment' });

		expect(rendered.textContent).toBe('About the file');

		await write(rendered, 'About the file\nand more');

		expect(host.submitted.map(edit => edit.operations)).toEqual([[{ op: 'setComment', at: block.anchor, lines: ['About the file', 'and more'] }]]);
		expect(screen.getByRole('group', { name: 'Comment' }).textContent).toBe('About the file and more');
	});

	it('renders a comment from its Markdown, and opens its Markdown text for editing on Enter', async () => {
		const { context } = editableContext();
		const block = { kind: 'comment' as const, id: 'comment', lines: ['about the file', '# Heading', '- an **item**'], anchor: { kind: 'resource' as const, subject: TEST_SUBJECT, run: 0 }, subject: TEST_SUBJECT };

		renderWebview(<FormEditorContext.Provider value={context}><CommentBlock block={block} version={1} /></FormEditorContext.Provider>);

		const rendered = screen.getByRole('group', { name: 'Comment' });

		expect(rendered.querySelector('h1')?.textContent).toBe('Heading');
		expect(rendered.querySelector('ul strong')?.textContent).toBe('item');
		expect(screen.queryByRole('textbox')).toBeNull();

		await act(async () => {
			fireEvent.keyDown(rendered, { key: 'Enter' });
		});

		const field = screen.getByRole('textbox', { name: getCommentEditingLabel('Comment') }) as HTMLTextAreaElement;

		expect(field.value).toBe('about the file\n# Heading\n- an **item**');
		expect(document.activeElement).toBe(field);
	});

	it('shows the text of a comment of a document the form cannot write', () => {
		const block = { kind: 'comment' as const, id: 'comment', lines: ['About the file'], anchor: { kind: 'document' as const, run: 0 }, subject: TEST_SUBJECT };

		renderWebview(<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}><CommentBlock block={block} version={1} /></FormEditorContext.Provider>);

		expect(screen.queryByRole('group', { name: 'Comment' })).toBeNull();
		expect(screen.getByText('About the file').closest('.comment-block')).not.toBeNull();
	});

	it('shows the comment of a property above its row, breaks its line on Enter without writing the row, and writes what was typed on Escape, which leaves the focus on the comment', async () => {
		const label = { ...createProperty('rdfs:label', [createLiteralView('Tree')]), comments: ['the name'] };
		const { host } = renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));
		const rendered = screen.getByRole('group', { name: 'Comment on the property' });

		expect(rendered.closest('.statement-property-comment')?.parentElement).toBe(screen.getByRole('group', { name: 'rdfs:label' }));

		const field = await open(rendered);

		await act(async () => {
			fireEvent.change(field, { target: { value: 'the common name' } });
			fireEvent.keyDown(field, { key: 'Enter' });
		});

		expect(host.submitted).toEqual([]);

		await act(async () => {
			fireEvent.keyDown(field, { key: 'Escape' });
		});

		const renderedAgain = screen.getByRole('group', { name: 'Comment on the property' });

		expect(document.activeElement).toBe(renderedAgain);
		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'property', subject: TEST_SUBJECT, predicate: RDFS.label }, lines: ['the common name'] }]);
	});

	it('writes a property comment, which Ctrl+Enter leaves with the focus on the comment', async () => {
		const label = { ...createProperty('rdfs:label', [createLiteralView('Tree')]), comments: ['the name'] };
		const { host } = renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));
		const field = await open(screen.getByRole('group', { name: 'Comment on the property' }));

		await act(async () => {
			fireEvent.change(field, { target: { value: 'the common name' } });
			fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
		});

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'property', subject: TEST_SUBJECT, predicate: RDFS.label }, lines: ['the common name'] }]);
		expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Comment on the property' }));
	});

	it('removes a comment confirmed empty', async () => {
		const label = { ...createProperty('rdfs:label', [createLiteralView('Tree')]), comments: ['the name'] };
		const { host } = renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));
		const field = await open(screen.getByRole('group', { name: 'Comment on the property' }));

		await act(async () => {
			fireEvent.change(field, { target: { value: '' } });
			fireEvent.keyDown(field, { key: 'Enter', metaKey: true });
		});

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'property', subject: TEST_SUBJECT, predicate: RDFS.label }, lines: [''] }]);
	});

	it('shows the comment ending the statements of a resource after its last row, and writes it there', async () => {
		const cardBody = { ...withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')])])), endComments: ['the end'] };
		const { host } = renderList(cardBody);
		const rendered = screen.getByRole('group', { name: 'Comment at the end' });

		const end = rendered.closest('.statement-end-comment');

		expect(end?.previousElementSibling?.classList.contains('statement-line')).toBe(true);
		expect(end?.nextElementSibling?.classList.contains('add-property-row')).toBe(true);

		await write(rendered, 'the very end');

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'end', subject: TEST_SUBJECT }, lines: ['the very end'] }]);
	});

	it('puts the comment of a resource above the text of the values of its row, and writes the comment of that value', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), { ...createIriView('ex:B', 'B'), comments: ['about B'] }])]));
		const { host } = renderList(cardBody);
		const field = screen.getByRole('group', { name: 'Comment on the value' });
		const editor = within(field.closest<HTMLElement>('.statement-line')!).getByLabelText('Values');

		expect(editor.textContent).toBe('A, B');
		expect(field.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

		await write(field, 'about B, edited');

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'value', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, anchor: cardBody.predicates[0].values[1].anchor }, lines: ['about B, edited'] }]);
	});

	it('writes the comment at the head of a nested node in the caption of its open card', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const nested: ResourceCardBodyData = { subject: node, leadingComments: ['the node'], predicates: [createProperty('rdfs:comment', [createLiteralView('inside')])] };
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:has', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const { host } = renderList(cardBody, [nested]);

		await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Expand' })));
		await write(screen.getByRole('group', { name: 'Comment on the node' }), 'the node, edited');

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'node', subject: node }, lines: ['the node, edited'] }]);
	});

	it('finishes a comment by Shift+Enter and goes on into the values of its row, naming its keys in the name of the text', async () => {
		const label = { ...createProperty('rdfs:label', [createLiteralView('Tree')]), comments: ['the name'] };
		const { host } = renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));
		const field = await open(screen.getByRole('group', { name: 'Comment on the property' }));

		expect(field.getAttribute('aria-label')).toBe('Comment on the property, Markdown. Ctrl or Cmd plus Enter to finish, Esc to cancel.');

		await act(async () => {
			fireEvent.change(field, { target: { value: 'the common name' } });
			fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });
		});

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'property', subject: TEST_SUBJECT, predicate: RDFS.label }, lines: ['the common name'] }]);
		expect(document.activeElement).toBe(within(screen.getByRole('group', { name: 'rdfs:label' })).getByLabelText('Value 1'));
	});

	it('removes a rendered comment by the command of removal, and keeps a move of it from its card', async () => {
		const label = { ...createProperty('rdfs:label', [createLiteralView('Tree')]), comments: ['the name'] };
		const { host } = renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));
		const rendered = screen.getByRole('group', { name: 'Comment on the property' });

		expect(await runCommand('moveUp', rendered)).toBe(true);
		expect(host.submitted).toEqual([]);

		await runCommand('remove', rendered);

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'property', subject: TEST_SUBJECT, predicate: RDFS.label }, lines: [''] }]);
	});

	describe('asked for with Ctrl+/', () => {
		const LABEL = withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), createProperty('rdfs:label', [createLiteralView('Tree'), createLiteralView('Baum', 'de')])]));

		/**
		 * Run Add comment above, as Ctrl+/ does, in an element.
		 * @param element The element.
		 */
		async function pressComment(element: Element): Promise<void> {
			await runCommand('insertCommentAbove', element);
		}

		it('opens an empty comment above the value whose field has the focus, which writes the comment of that value', async () => {
			const { host } = renderList(LABEL);

			await pressComment(screen.getByLabelText('Value 2'));

			const field = screen.getByLabelText(getCommentEditingLabel('Comment on the value'));

			expect(document.activeElement).toBe(field);
			expect(field.closest('.statement-value')?.querySelector('[data-value-index="1"]')).not.toBeNull();

			await write(field, 'the German name');

			expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'value', subject: TEST_SUBJECT, predicate: RDFS.label, anchor: LABEL.predicates[1].values[1].anchor }, lines: ['the German name'] }]);
			expect(screen.queryByLabelText(getCommentEditingLabel('Comment on the value'))).toBeNull();
		});

		it('opens an empty comment above the property from its predicate field, and writes nothing when left empty', async () => {
			const { host } = renderList(LABEL);
			const row = screen.getByRole('group', { name: 'rdfs:label' });

			await pressComment(row.querySelector('.statement-predicate .input-field')!);

			const field = screen.getByLabelText(getCommentEditingLabel('Comment on the property'));

			expect(document.activeElement).toBe(field);

			await act(async () => fireEvent.blur(field));

			expect(host.submitted).toEqual([]);
			expect(screen.queryByLabelText(getCommentEditingLabel('Comment on the property'))).toBeNull();
		});

		it('takes the focus to the comment a value has already', async () => {
			const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), createProperty('rdfs:label', [{ ...createLiteralView('Tree'), comments: ['the name'] }])]));

			renderList(cardBody);
			await pressComment(within(screen.getByRole('group', { name: 'rdfs:label' })).getByLabelText('Value 1'));

			expect(screen.getAllByLabelText(getCommentEditingLabel('Comment on the value'))).toHaveLength(1);
			expect(document.activeElement).toBe(screen.getByLabelText(getCommentEditingLabel('Comment on the value')));
		});

		it('opens the comment above a nested card from its header', async () => {
			const node = RdfDataFactory.blankNode('b1');
			const nested: ResourceCardBodyData = { subject: node, predicates: [createProperty('rdfs:comment', [createLiteralView('inside')])] };
			const cardBody = withAnchors(createTestCardBody([createProperty('ex:has', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
			const { host } = renderList(cardBody, [nested]);

			await pressComment(screen.getByRole('button', { name: 'Expand' }));
			await write(screen.getByLabelText(getCommentEditingLabel('Comment on the value')), 'the node');

			expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'value', subject: TEST_SUBJECT, predicate: `${TEST_NAMESPACES.ex}has`, anchor: cardBody.predicates[0].values[0].anchor }, lines: ['the node'] }]);
		});
	});
});

describe('CommentField, above a value', () => {
	const VALUES = withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [{ ...createIriView('ex:A', 'A'), comments: ['about A'] }, createIriView('ex:B', 'B'), createIriView('ex:C', 'C')])]));

	it('moves the comment to the value after its own by its command, and has a grip that drags it', async () => {
		const { host } = renderList(VALUES);
		const anchors = VALUES.predicates[0].values.map(value => value.anchor!);
		const rendered = screen.getByRole('group', { name: 'Comment on the value' });

		await runCommand('moveDown', rendered);

		expect(host.submitted[0].operations).toEqual([{
			op: 'moveCommentTo',
			at: { kind: 'value', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, anchor: anchors[0] },
			to: { kind: 'value', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, anchor: anchors[1] }
		}]);
		expect(rendered.closest('.comment-field')?.querySelector('.comment-grip [aria-label="Move comment"]')).not.toBeNull();
	});
});
