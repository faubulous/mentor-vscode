// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { MarkdownContent } from './markdown-content';

/**
 * Render a Markdown text.
 * @param text The text.
 * @param highlight The text whose matches are marked.
 * @returns The element holding the rendered comment.
 */
function rendered(text: string, highlight?: string): HTMLElement {
	return render(<div><MarkdownContent text={text} highlight={highlight} /></div>).container.firstElementChild as HTMLElement;
}

/**
 * The tags of the children of an element, in order.
 * @param element The element.
 * @returns The tag names, in lower case.
 */
function tagsOf(element: Element): string[] {
	return Array.from(element.children, child => child.tagName.toLowerCase());
}

describe('MarkdownContent', () => {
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

	it('joins the lines of a paragraph, as the editor does, and keeps a lone * as text', () => {
		expect(rendered('one\ntwo').querySelector('p')?.textContent).toBe('one two');
		expect(rendered('2 * 3 and a*').textContent).toBe('2 * 3 and a*');
	});

	it('marks the matches of the find in the text, also inside its formatting', () => {
		const element = rendered('a **tree** and a tree', 'tree');

		expect(Array.from(element.querySelectorAll('mark.filter-match'), mark => mark.textContent)).toEqual(['tree', 'tree']);
		expect(element.querySelector('strong mark')).not.toBeNull();
	});

	it('shows HTML as its text', () => {
		expect(rendered('a <b>bold</b> word').textContent).toBe('a <b>bold</b> word');
	});
});
