// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { CommentMarkdown } from './comment-markdown';

/**
 * Render the Markdown text of a comment.
 * @param text The text.
 * @returns The element holding the rendered comment.
 */
function rendered(text: string): HTMLElement {
	return render(<div><CommentMarkdown text={text} /></div>).container.firstElementChild as HTMLElement;
}

/**
 * The tags of the children of an element, in order.
 * @param element The element.
 * @returns The tag names, in lower case.
 */
function tagsOf(element: Element): string[] {
	return Array.from(element.children, child => child.tagName.toLowerCase());
}

describe('CommentMarkdown', () => {
	it('renders code, bold, italic and links in the text', () => {
		const element = rendered('a `sh:path` is **required**, *not* [optional](https://example.org)');

		expect(element.querySelector('code')?.textContent).toBe('sh:path');
		expect(element.querySelector('strong')?.textContent).toBe('required');
		expect(element.querySelector('em')?.textContent).toBe('not');
		expect(element.querySelector('a')?.getAttribute('href')).toBe('https://example.org');
		expect(element.textContent).toBe('a sh:path is required, not optional');
	});

	it('renders headings, paragraphs and lists as the editor draws them, the items holding paragraphs', () => {
		const element = rendered('# Title\n\n## Part\n\nsome text\n\n- first\n- second\n\n1. one');

		expect(tagsOf(element)).toEqual(['h1', 'h2', 'p', 'ul', 'ol']);
		expect(Array.from(element.querySelectorAll('ul > li > p')).map(item => item.textContent)).toEqual(['first', 'second']);
	});

	it('keeps the lines of a paragraph, and a lone * as text', () => {
		expect(rendered('one\ntwo').querySelector('p')?.textContent).toBe('one\ntwo');
		expect(rendered('2 * 3 and a*').textContent).toBe('2 * 3 and a*');
	});

	it('shows HTML as its text', () => {
		expect(rendered('a <b>bold</b> word').textContent).toBe('a <b>bold</b> word');
	});
});
