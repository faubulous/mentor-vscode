import { ReactNode } from 'react';
import type { Nodes, Parents } from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { HighlightedText } from './highlighted-text';

/**
 * Properties of the {@link MarkdownContent} component.
 */
export interface MarkdownContentProps {
	/**
	 * The Markdown text, its lines separated by line breaks.
	 */
	text: string;

	/**
	 * The text the find of the form looks for, whose matches in the text are marked.
	 */
	highlight?: string;
}

/**
 * A Markdown text, as of a comment or a value, rendered as CommonMark reads it into the elements
 * the Markdown editor draws its text with, so the text does not move as it opens for editing:
 * paragraphs, headings, lists, quotes, code, and in the text bold, italic, code and links. The
 * matches of the find of the form are marked in the text.
 * @param props The text.
 * @returns The rendered text.
 */
export function MarkdownContent({ text, highlight }: MarkdownContentProps): React.JSX.Element {
	return <>{_renderChildren(fromMarkdown(text), highlight)}</>;
}

/**
 * Render the children of a node of the Markdown tree.
 * @param parent The node.
 * @param highlight The text whose matches are marked.
 * @returns The elements.
 */
function _renderChildren(parent: Parents, highlight: string | undefined): ReactNode[] {
	return parent.children.map((child, index) => _renderNode(child, index, highlight));
}

/**
 * Render a node of the Markdown tree as the editor draws it; HTML, images and other nodes the
 * editor does not format are shown as their text.
 * @param node The node.
 * @param key The key of the node among its siblings.
 * @param highlight The text whose matches are marked.
 * @returns The element.
 */
function _renderNode(node: Nodes, key: number, highlight: string | undefined): ReactNode {
	const children = (parent: Parents): ReactNode[] => _renderChildren(parent, highlight);

	switch (node.type) {
		case 'paragraph':
			return <p key={key}>{children(node)}</p>;
		case 'heading':
			return _renderHeading(node.depth, children(node), key);
		case 'list':
			return node.ordered
				? <ol key={key} start={node.start ?? undefined}>{children(node)}</ol>
				: <ul key={key}>{children(node)}</ul>;
		case 'listItem':
			return <li key={key}>{children(node)}</li>;
		case 'blockquote':
			return <blockquote key={key}>{children(node)}</blockquote>;
		case 'code':
			return <pre key={key}><code>{node.value}</code></pre>;
		case 'thematicBreak':
			return <hr key={key} />;
		case 'strong':
			return <strong key={key}>{children(node)}</strong>;
		case 'emphasis':
			return <em key={key}>{children(node)}</em>;
		case 'inlineCode':
			return <code key={key}>{node.value}</code>;
		case 'link':
			return <a key={key} href={node.url} title={node.title ?? undefined}>{children(node)}</a>;
		case 'break':
			return <br key={key} />;
		case 'text':
		case 'html':
			return _renderText(node.type === 'text' ? _joinLines(node.value) : node.value, key, highlight);
		case 'image':
			return node.alt ?? '';
		default:
			return 'children' in node ? <span key={key}>{children(node)}</span> : null;
	}
}

/**
 * Render a text, with the matches of the find marked.
 * @param text The text.
 * @param key The key of the text among its siblings.
 * @param highlight The text whose matches are marked.
 * @returns The text.
 */
function _renderText(text: string, key: number, highlight: string | undefined): ReactNode {
	return highlight ? <HighlightedText key={key} text={text} query={highlight} /> : text;
}

/**
 * Join the lines of a text in a paragraph with spaces, as CommonMark reads a soft line break and the
 * editor shows it, so the text wraps at the width of its box rather than where its source breaks.
 * @param text The text.
 * @returns The text on one line.
 */
function _joinLines(text: string): string {
	return text.replace(/[ \t]*\n[ \t]*/g, ' ');
}

/**
 * Render a heading of a level.
 * @param depth The level, from one to six.
 * @param children The content of the heading.
 * @param key The key of the heading among its siblings.
 * @returns The element.
 */
function _renderHeading(depth: number, children: ReactNode[], key: number): React.JSX.Element {
	switch (depth) {
		case 1:
			return <h1 key={key}>{children}</h1>;
		case 2:
			return <h2 key={key}>{children}</h2>;
		case 3:
			return <h3 key={key}>{children}</h3>;
		case 4:
			return <h4 key={key}>{children}</h4>;
		case 5:
			return <h5 key={key}>{children}</h5>;
		default:
			return <h6 key={key}>{children}</h6>;
	}
}
