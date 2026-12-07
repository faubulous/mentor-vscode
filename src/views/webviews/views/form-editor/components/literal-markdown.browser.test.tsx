import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, render, within } from '@testing-library/react';
import { RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { TEST_NAMESPACES, TEST_SUBJECT, createLiteralView, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ResourceCardBodyData } from '../form-editor-model';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { StatementList } from './statement-list';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * A resource with a plain label and a comment, whose property takes Markdown.
 */
const CARD_BODY: ResourceCardBodyData = withAnchors(createTestCardBody([
	{ predicate: { term: RdfDataFactory.namedNode(RDFS.label), prefixedName: 'rdfs:label', editable: true }, values: [createLiteralView('Tree **tall**', 'en')] },
	{ predicate: { term: RdfDataFactory.namedNode(RDFS.comment), prefixedName: 'rdfs:comment', editable: true }, values: [createLiteralView('A **tall** plant', 'en')] }
]));

/**
 * Render the statements about the resource, the values of `rdfs:comment` taking Markdown, written
 * through a controller over a recording host, with a button after them to take the focus to.
 * @param readOnly Whether the document only reads.
 * @returns The recording host.
 */
function renderList(readOnly = false) {
	const host = createEditingHostStub();
	const editing = readOnly ? undefined : new EditingController(host);
	const dataService = createResourceDataServiceStub([CARD_BODY]);
	const context = { readOnly, editing, namespaces: NAMESPACES, languageTags: {}, resources: [], markdownPredicates: [RdfDataFactory.namedNode(RDFS.comment)] };

	render(
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible', paddingTop: 80 }}>
			<FormEditorContext.Provider value={context}>
				<article className="resource-card is-expanded" style={{ width: 900 }}>
					<div className="resource-card-body">
						<StatementList cardBody={CARD_BODY} dataService={dataService} depth={0} visited={[CARD_BODY.subject]} />
					</div>
				</article>
			</FormEditorContext.Provider>
			<button type="button" className="outside">Outside</button>
		</div>
	);

	return { host };
}

/**
 * The row of a predicate.
 * @param prefixedName The prefixed name of the predicate.
 * @returns The row.
 */
function rowOf(prefixedName: string): HTMLElement {
	const iri = prefixedName === 'rdfs:label' ? RDFS.label : RDFS.comment;

	return document.querySelector<HTMLElement>(`.statement-line[data-predicate="${iri}"]`)!;
}

/**
 * The text of the comment of the resource at rest, which opens its editor as it takes the focus.
 * @returns The element.
 */
function commentText(): HTMLElement {
	return within(rowOf('rdfs:comment')).getByRole('textbox', { name: 'Value 1' });
}

/**
 * Wait until the editor of the Markdown text is drawn and has the focus.
 * @returns The text of the editor.
 */
async function editorText(): Promise<HTMLElement> {
	await expect.poll(() => document.activeElement?.classList.contains('ProseMirror')).toBe(true);

	return document.activeElement as HTMLElement;
}

/**
 * Move the focus out of the list, to the button after it.
 */
async function leaveList(): Promise<void> {
	await act(async () => userEvent.click(document.querySelector<HTMLElement>('.outside')!));
}

describe('Literals of a property that takes Markdown, in a browser', () => {
	it('renders the text of such a property formatted, and leaves the text of another property a text area', async () => {
		renderList();

		expect(commentText().querySelector('strong')?.textContent).toBe('tall');
		expect(within(rowOf('rdfs:label')).getByLabelText('Value 1')).toBeInstanceOf(HTMLTextAreaElement);
		expect(within(rowOf('rdfs:label')).getByLabelText<HTMLTextAreaElement>('Value 1').value).toBe('Tree **tall**');
	});

	it('renders the text formatted where the document only reads', async () => {
		renderList(true);

		const value = rowOf('rdfs:comment').querySelector('.literal-value.is-markdown')!;

		expect(value.querySelector('strong')?.textContent).toBe('tall');
		expect(value.querySelector('.literal-annotation')?.textContent).toBe('en');
		expect(rowOf('rdfs:label').querySelector('.literal-value.is-markdown')).toBeNull();
	});

	it('opens the editor in place of the text as a click gives it the focus, moving nothing, and offers no headings', async () => {
		renderList();

		const text = commentText();
		const before = text.getBoundingClientRect();

		await userEvent.click(text);

		const editor = await editorText();
		const after = text.getBoundingClientRect();

		expect(editor.querySelector('strong')?.textContent).toBe('tall');
		expect(after.top).toBe(before.top);
		expect(after.height).toBe(before.height);

		await userEvent.keyboard('{Shift>}{Home}{/Shift}');

		await expect.poll(() => document.querySelector('.markdown-toolbar[data-show="true"]')).not.toBeNull();

		const labels = Array.from(document.querySelectorAll('.markdown-toolbar-button')).map(button => button.getAttribute('aria-label'));

		expect(labels).toEqual(['Bold', 'Italic', 'Code', 'Link']);
	});

	it('keeps a # typed at the start of a line as text, as a value takes no headings', async () => {
		const { host } = renderList();

		await userEvent.click(commentText());
		await editorText();
		await userEvent.keyboard('{Control>}a{/Control}# Title');

		expect(document.activeElement?.querySelector('h1')).toBeNull();

		await leaveList();

		await expect.poll(() => host.submitted.length).toBe(1);
		expect(host.submitted[0].operations[0]).toEqual({ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.comment, values: [{ kind: 'term', term: RdfDataFactory.literal('\\# Title', 'en') }] });
	});

	it('writes the Markdown of the edited text as the focus leaves the row, and renders it at rest again', async () => {
		const { host } = renderList();

		await userEvent.click(commentText());
		await editorText();
		await userEvent.keyboard('{Control>}{End}{/Control} with ');
		await userEvent.keyboard('{Control>}b{/Control}leaves');
		await leaveList();

		await expect.poll(() => host.submitted.length).toBe(1);
		expect(host.submitted[0].operations[0]).toEqual({ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.comment, values: [{ kind: 'term', term: RdfDataFactory.literal('A **tall** plant with **leaves**', 'en') }] });
		expect(document.querySelector('.ProseMirror')).toBeNull();
	});

	it('goes on to the field of a new value with Ctrl+Enter, leaves the value for it with Escape, and removes an emptied value with Backspace', async () => {
		const { host } = renderList();

		await userEvent.click(commentText());
		await editorText();
		await userEvent.keyboard('{Control>}{End}{/Control}!{Control>}{Enter}{/Control}');

		expect(document.activeElement).toBe(within(rowOf('rdfs:comment')).getByLabelText('New value'));
		expect(host.submitted[0].operations[0]).toEqual({ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.comment, values: [{ kind: 'term', term: RdfDataFactory.literal('A **tall** plant!', 'en') }] });

		await userEvent.click(commentText());
		await editorText();
		await userEvent.keyboard('{Escape}');

		expect(document.activeElement).toBe(within(rowOf('rdfs:comment')).getByLabelText('New value'));

		await userEvent.click(commentText());
		await editorText();
		await userEvent.keyboard('{Control>}a{/Control}{Backspace}{Backspace}');

		expect(within(rowOf('rdfs:comment')).queryByLabelText('Value 1')).toBeNull();
		expect(document.activeElement).toBe(within(rowOf('rdfs:comment')).getByLabelText('New value'));
	});

	it('takes the focus from the keyboard as a field of the values, opening the editor with the caret at the end', async () => {
		renderList();

		within(rowOf('rdfs:label')).getByLabelText('Value 1').focus();
		await runCommand('focusNextRow');

		const editor = await editorText();
		const selection = document.getSelection()!;

		expect(editor.closest('.statement-line')).toBe(rowOf('rdfs:comment'));
		expect(selection.isCollapsed).toBe(true);
		expect(selection.focusNode?.textContent?.endsWith('plant')).toBe(true);
		expect(selection.focusOffset).toBe(selection.focusNode?.textContent?.length);
	});
});
