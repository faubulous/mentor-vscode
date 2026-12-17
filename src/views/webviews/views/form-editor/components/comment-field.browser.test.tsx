import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { TEST_SUBJECT } from '@src/utilities/mocks/statement-fixtures';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { CommentBlock } from './comment-block';

/**
 * Where the comments of the tests are written: at the head of the document.
 */
const ANCHOR = { kind: 'resource' as const, subject: TEST_SUBJECT, run: 0 };

/**
 * Render a comment between the cards, in the content column of a form that writes it through a
 * controller over a recording host, with a button after it to take the focus to.
 * @param lines The lines of the comment.
 * @param paneWidth The width of the pane of the form.
 * @returns The recording host.
 */
function renderComment(lines: string[], paneWidth = 900) {
	const host = createEditingHostStub();
	const context = { readOnly: false, editing: new EditingController(host), namespaces: [], languageTags: {}, resources: [] };
	const block = { kind: 'comment' as const, id: 'comment', lines, anchor: ANCHOR, subject: TEST_SUBJECT };

	render(
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible', paddingTop: 80 }}>
			<div className="form-editor-scroll" style={{ width: paneWidth }}>
				<FormEditorContext.Provider value={context}>
					<div className="form-editor-content">
						<div className="form-block">
							<CommentBlock block={block} version={1} />
						</div>
					</div>
				</FormEditorContext.Provider>
			</div>
			<button type="button" className="outside">Outside</button>
		</div>
	);

	return { host };
}

/**
 * The comment at rest, which takes the focus and a click.
 * @returns The element.
 */
function restingComment(): HTMLElement {
	return screen.getByRole('group', { name: 'Comment' });
}

/**
 * Wait until the editor of the comment is drawn and has the focus.
 * @returns The text of the editor.
 */
async function editorText(): Promise<HTMLElement> {
	await expect.poll(() => document.activeElement?.classList.contains('ProseMirror')).toBe(true);

	return document.activeElement as HTMLElement;
}

/**
 * Open the comment with the caret at the end of its text, as Enter on it does.
 * @returns The text of the editor.
 */
async function openAtEnd(): Promise<HTMLElement> {
	restingComment().focus();
	await userEvent.keyboard('{Enter}');

	return editorText();
}

/**
 * The boxes of the blocks of a text, rounded to whole pixels.
 * @param text The element holding the blocks.
 * @returns The left, top, width and height of each block.
 */
function blockBoxesOf(text: Element): number[][] {
	return Array.from(text.children, block => {
		const box = block.getBoundingClientRect();

		return [box.left, box.top, box.width, box.height].map(Math.round);
	});
}

/**
 * Finish the editing with Ctrl+Enter.
 */
async function commit(): Promise<void> {
	await userEvent.keyboard('{Control>}{Enter}{/Control}');
}

describe('CommentField, edited as formatted text', () => {
	it('opens where it is clicked, its blocks standing where they stood at rest', async () => {
		const { host } = renderComment(['# About', '', 'First **part** of it', '', '- one', '- two']);
		const before = blockBoxesOf(restingComment().querySelector('.markdown-text')!);
		const paragraph = restingComment().querySelector('p')!;

		await userEvent.click(paragraph, { position: { x: 1, y: paragraph.offsetHeight / 2 } });

		const text = await editorText();

		expect(text.getAttribute('aria-label')).toBe('Comment, Markdown. Ctrl or Cmd plus Enter to finish, Esc to cancel.');
		expect(blockBoxesOf(text)).toEqual(before);

		await userEvent.keyboard('X');
		await commit();

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: ['# About', '', 'XFirst **part** of it', '', '- one', '- two'] }]);
	});

	it('turns Markdown typed at the start of a line and around a text into its formatting, and writes it as Markdown', async () => {
		const { host } = renderComment(['start']);
		const text = await openAtEnd();

		await userEvent.keyboard('{Enter}## Part{Enter}some **bold** text{Enter}- item');

		expect(text.querySelector('h2')?.textContent).toBe('Part');
		expect(text.querySelector('p strong')?.textContent).toBe('bold');
		expect(text.querySelector('ul > li')?.textContent).toBe('item');

		await commit();

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: ['start', '', '## Part', '', 'some **bold** text', '', '- item'] }]);
	});

	it('writes what was typed on Escape, keeping the focus on the comment at rest', async () => {
		const { host } = renderComment(['the text']);

		await openAtEnd();
		await userEvent.keyboard(' and more{Escape}');

		expect(restingComment().textContent).toBe('the text and more');
		expect(document.activeElement).toBe(restingComment());
		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: ['the text and more'] }]);
	});

	it('writes what was typed as the focus leaves the comment', async () => {
		const { host } = renderComment(['the text']);

		await openAtEnd();
		await userEvent.keyboard(' and more');
		await userEvent.click(screen.getByRole('button', { name: 'Outside' }));

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: ['the text and more'] }]);
		expect(restingComment().textContent).toBe('the text and more');
	});

	it('writes nothing for a comment opened and finished unchanged, and keeps the Markdown of the blocks not edited', async () => {
		const { host } = renderComment(['* a star item', '', '__strong__ start']);

		await openAtEnd();
		await commit();

		expect(host.submitted).toEqual([]);

		await openAtEnd();
		await userEvent.keyboard(', edited');
		await commit();

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: ['* a star item', '', '__strong__ start, edited'] }]);
	});

	it('pastes the plain text of the clipboard, without the formatting of the application it comes from', async () => {
		renderComment(['the text']);

		const text = await openAtEnd();
		const clipboard = new DataTransfer();

		clipboard.setData('text/html', '<h1>Big</h1><p><b>bold</b></p>');
		clipboard.setData('text/plain', ' pasted');

		await act(async () => {
			text.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
		});

		expect(text.textContent).toBe('the text pasted');
		expect(text.querySelector('h1, strong')).toBeNull();
	});

	it('shows what it takes while its text is empty', async () => {
		renderComment(['the text']);

		const text = await openAtEnd();

		await userEvent.keyboard('{Control>}a{/Control}{Backspace}');

		const empty = text.querySelector('.is-placeholder')!;

		expect(empty.getAttribute('data-placeholder')).toBe('Write a comment. Markdown works: # heading, bold, - list');
		expect(getComputedStyle(empty, '::before').content).toBe('"Write a comment. Markdown works: # heading, bold, - list"');

		await userEvent.keyboard('a');

		expect(text.querySelector('.is-placeholder')).toBeNull();
	});

	it('shows its ⋮ button while it has the focus and while it is edited, whose menu removes the comment being edited', async () => {
		const { host } = renderComment(['the text']);
		const button = () => document.querySelector<HTMLElement>('.comment-menu > [aria-label="More actions for the comment"]')!;

		expect(getComputedStyle(button()).visibility).toBe('hidden');

		restingComment().focus();

		expect(getComputedStyle(button()).visibility).toBe('visible');

		await openAtEnd();

		expect(getComputedStyle(button()).visibility).toBe('visible');

		await userEvent.click(button());

		expect(screen.getByRole('menuitem', { name: /Edit comment/ }).hasAttribute('disabled')).toBe(true);

		await userEvent.click(screen.getByRole('menuitem', { name: /Remove comment/ }));

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: [''] }]);
	});

	it('marks the comment by a bar in the margin on its left while it has the focus, without moving its text', async () => {
		renderComment(['the text']);

		const comment = restingComment();
		const left = comment.querySelector('p')!.getBoundingClientRect().left;

		screen.getByRole('button', { name: 'Outside' }).focus();
		await userEvent.keyboard('{Shift>}{Tab}{/Shift}');

		const bar = getComputedStyle(comment, '::before');

		expect(document.activeElement).toBe(comment);
		expect(bar.backgroundColor).toBe('rgb(0, 120, 212)');
		expect(parseFloat(bar.left)).toBeLessThan(0);
		expect(comment.querySelector('p')!.getBoundingClientRect().left).toBe(left);
	});

	it('starts its text just before the column of the cards, at the same place in a wide pane and a narrow one', async () => {
		const textEdge = () => restingComment().querySelector('p')!.getBoundingClientRect().left - document.querySelector('.form-block')!.getBoundingClientRect().left;

		renderComment(['the text']);

		expect(textEdge()).toBe(-7);

		cleanup();
		renderComment(['the text'], 500);

		expect(textEdge()).toBe(-7);
	});
});

describe('CommentField, its toolbar over selected text', () => {
	/**
	 * The toolbar, which the editor puts beside the text.
	 * @returns The toolbar.
	 */
	const toolbar = () => document.querySelector<HTMLElement>('.markdown-toolbar')!;

	/**
	 * Open the comment and select the last word of its text.
	 * @param word The length of the word.
	 * @returns The text of the editor.
	 */
	async function selectLastWord(word: number): Promise<HTMLElement> {
		const text = await openAtEnd();

		await userEvent.keyboard(`{Shift>}${'{ArrowLeft}'.repeat(word)}{/Shift}`);
		await expect.poll(() => toolbar()?.dataset.show).toBe('true');

		return text;
	}

	it('shows over the selection while text is selected, its buttons pressed for the formatting of the selection, and hides as the selection collapses', async () => {
		renderComment(['the **text**']);

		const text = await selectLastWord(4);
		const bar = toolbar().getBoundingClientRect();
		const word = text.querySelector('strong')!.getBoundingClientRect();
		const bold = within(toolbar()).getByRole('button', { name: 'Bold' });

		expect(bar.bottom).toBeLessThanOrEqual(word.top);
		expect(document.elementFromPoint(bar.left + bar.width / 2, bar.top + bar.height / 2)?.closest('.markdown-toolbar')).toBe(toolbar());
		expect(bold.getAttribute('aria-pressed')).toBe('true');
		expect(within(toolbar()).getByRole('button', { name: 'Italic' }).getAttribute('aria-pressed')).toBe('false');

		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => toolbar().dataset.show).toBe('false');
	});

	it('toggles the formatting of the selection by its buttons, the focus staying in the text', async () => {
		const { host } = renderComment(['the text']);
		const text = await selectLastWord(4);

		await userEvent.click(within(toolbar()).getByRole('button', { name: 'Bold' }));
		await userEvent.click(within(toolbar()).getByRole('button', { name: 'Italic' }));

		expect(document.activeElement).toBe(text);
		expect(text.querySelector('em strong, strong em')?.textContent).toBe('text');

		await userEvent.click(within(toolbar()).getByRole('button', { name: 'Bold' }));
		await commit();

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: ['the *text*'] }]);
	});

	it('marks the selection as code by its button', async () => {
		const { host } = renderComment(['the text']);

		await selectLastWord(4);
		await userEvent.click(within(toolbar()).getByRole('button', { name: 'Code' }));
		await commit();

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: ['the `text`'] }]);
	});

	it('turns the line of the selection into a heading of a level by its buttons', async () => {
		const { host } = renderComment(['intro', '', 'the part']);
		const text = await selectLastWord(4);
		const heading = (level: number) => within(toolbar()).getByRole('button', { name: `Heading ${level}` });

		await userEvent.click(heading(2));

		expect(text.querySelector('h2')?.textContent).toBe('the part');
		expect(heading(2).getAttribute('aria-pressed')).toBe('true');
		expect(heading(1).getAttribute('aria-pressed')).toBe('false');

		await userEvent.click(heading(1));
		await commit();

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: ['intro', '', '# the part'] }]);
	});

	it('turns a heading back into text by its pressed button', async () => {
		const { host } = renderComment(['intro', '', '# the part']);

		await selectLastWord(4);
		await userEvent.click(within(toolbar()).getByRole('button', { name: 'Heading 1' }));
		await commit();

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: ['intro', '', 'the part'] }]);
	});

	it('offers no heading for a line that starts an item of a list', async () => {
		renderComment(['- an item']);
		await selectLastWord(4);

		expect(within(toolbar()).getByRole('button', { name: 'Heading 1' }).hasAttribute('disabled')).toBe(true);
		expect(within(toolbar()).getByRole('button', { name: 'Bold' }).hasAttribute('disabled')).toBe(false);
	});

	it('links the selection to an address typed in place of its buttons, where Escape goes back to the text without giving it up', async () => {
		const { host } = renderComment(['see the guide']);
		const text = await selectLastWord(5);

		await userEvent.click(within(toolbar()).getByRole('button', { name: 'Link' }));

		const address = within(toolbar()).getByRole('textbox', { name: 'Link address' });

		expect(document.activeElement).toBe(address);

		await userEvent.keyboard('https://example.org{Escape}');

		expect(document.activeElement).toBe(text);
		expect(text.querySelector('a')).toBeNull();

		await userEvent.click(within(toolbar()).getByRole('button', { name: 'Link' }));
		await userEvent.keyboard('https://example.org{Enter}');

		expect(document.activeElement).toBe(text);
		expect(text.querySelector('a')?.textContent).toBe('guide');
		expect(within(toolbar()).getByRole('button', { name: 'Remove link' }).getAttribute('aria-pressed')).toBe('true');

		await commit();

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: ANCHOR, lines: ['see the [guide](https://example.org)'] }]);
	});
});
