import { ReactNode } from 'react';
import type { Nodes, Parents } from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';

/**
 * Properties of the {@link CommentMarkdown} component.
 */
export interface CommentMarkdownProps {
	/**
	 * The Markdown text of the comment, its lines separated by line breaks.
	 */
	text: string;
}

/**
 * A comment rendered from its Markdown as CommonMark reads it, into the elements the editor of the
 * comment draws its text with, so the comment does not move as it opens for editing: paragraphs,
 * headings, lists, quotes, code, and in the text bold, italic, code and links.
 * @param props The text of the comment.
 * @returns The rendered comment.
 */
export function CommentMarkdown({ text }: CommentMarkdownProps): React.JSX.Element {
	return <>{_renderChildren(fromMarkdown(text))}</>;
}

/**
 * Render the children of a node of the Markdown tree.
 * @param parent The node.
 * @returns The elements.
 */
function _renderChildren(parent: Parents): ReactNode[] {
	return parent.children.map((child, index) => _renderNode(child, index));
}

/**
 * Render a node of the Markdown tree as the editor draws it; HTML, images and other nodes the
 * editor does not format are shown as their text.
 * @param node The node.
 * @param key The key of the node among its siblings.
 * @returns The element.
 */
function _renderNode(node: Nodes, key: number): ReactNode {
	switch (node.type) {
		case 'paragraph':
			return <p key={key}>{_renderChildren(node)}</p>;
		case 'heading':
			return _renderHeading(node.depth, _renderChildren(node), key);
		case 'list':
			return node.ordered
				? <ol key={key} start={node.start ?? undefined}>{_renderChildren(node)}</ol>
				: <ul key={key}>{_renderChildren(node)}</ul>;
		case 'listItem':
			return <li key={key}>{_renderChildren(node)}</li>;
		case 'blockquote':
			return <blockquote key={key}>{_renderChildren(node)}</blockquote>;
		case 'code':
			return <pre key={key}><code>{node.value}</code></pre>;
		case 'thematicBreak':
			return <hr key={key} />;
		case 'strong':
			return <strong key={key}>{_renderChildren(node)}</strong>;
		case 'emphasis':
			return <em key={key}>{_renderChildren(node)}</em>;
		case 'inlineCode':
			return <code key={key}>{node.value}</code>;
		case 'link':
			return <a key={key} href={node.url} title={node.title ?? undefined}>{_renderChildren(node)}</a>;
		case 'break':
			return <br key={key} />;
		case 'text':
		case 'html':
			return node.value;
		case 'image':
			return node.alt ?? '';
		default:
			return 'children' in node ? <span key={key}>{_renderChildren(node)}</span> : null;
	}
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
