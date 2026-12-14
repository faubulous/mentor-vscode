import type { ManchesterProblem } from '@faubulous/mentor-rdf-parsers';
import { ManchesterTokenData } from '../form-editor-model';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ManchesterSegment, getManchesterSegments } from '../state/manchester-expressions';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { getResourceTooltipAttributes } from './resource-tooltip';

/**
 * The class of a line of the text of values.
 */
export const VALUE_TEXT_LINE_CLASS = 'value-text-line';

/**
 * The class of the line that holds the caret, which is framed while the editor has the focus.
 */
export const CURRENT_LINE_CLASS = 'is-current';

/**
 * A selection in the text of values, by the offsets of where it was started and where it ends,
 * the caret; the same for a caret without a selection.
 */
export interface ValueTextSelection {
	/**
	 * Where the selection was started.
	 */
	anchor: number;

	/**
	 * Where the selection ends, where the caret stands.
	 */
	focus: number;
}

/**
 * Show the text of values in an element: each line of the text as a line element, its parts
 * coloured by their tokens, the names of resources in the colour of links, and the problems
 * underlined. What the element showed before is replaced.
 * @param root The element.
 * @param text The text.
 * @param tokens The tokens of the text.
 * @param problems The problems of the text.
 */
export function renderValueText(root: HTMLElement, text: string, tokens: readonly ManchesterTokenData[], problems: readonly ManchesterProblem[]): void {
	const segments = getManchesterSegments(text, tokens, problems);
	const lines: HTMLElement[] = [_lineElement()];

	for (const segment of segments) {
		segment.text.split('\n').forEach((part, index) => {
			if (index > 0) {
				lines.push(_lineElement());
			}

			if (part !== '') {
				lines[lines.length - 1].append(_segmentNode({ ...segment, text: part }));
			}
		});
	}

	for (const line of lines.filter(element => element.childNodes.length === 0)) {
		line.append(document.createElement('br'));
	}

	root.replaceChildren(...lines);
}

/**
 * The text of the element of values, as the user edited it: the text of its lines, each line
 * ending with a line end but the last.
 * @param root The element, or a part of it.
 * @returns The text.
 */
export function getValueTextOf(root: Node): string {
	const lines: string[] = [];
	let current: string | undefined;

	root.childNodes.forEach(node => {
		if (node instanceof HTMLElement && node.tagName === 'DIV') {
			if (current !== undefined) {
				lines.push(current);
			}

			current = _textOf(node);
		} else {
			current = (current ?? '') + _textOf(node);
		}
	});

	if (current !== undefined) {
		lines.push(current);
	}

	return lines.join('\n');
}

/**
 * The selection in the element of values, as {@link getValueTextOf} writes the text.
 * @param root The element.
 * @returns The selection, or `undefined` where it is not in the element.
 */
export function getValueTextSelection(root: HTMLElement): ValueTextSelection | undefined {
	const selection = root.ownerDocument.getSelection();

	if (!selection || selection.rangeCount === 0 || !root.contains(selection.focusNode) || !root.contains(selection.anchorNode)) {
		return undefined;
	}

	return { anchor: _offsetOf(root, selection.anchorNode!, selection.anchorOffset), focus: _offsetOf(root, selection.focusNode!, selection.focusOffset) };
}

/**
 * Select in the element of values, or put the caret there.
 * @param root The element.
 * @param selection The selection.
 */
export function setValueTextSelection(root: HTMLElement, selection: ValueTextSelection): void {
	const anchor = _positionAt(root, selection.anchor);
	const focus = _positionAt(root, selection.focus);

	root.ownerDocument.getSelection()?.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
}

/**
 * Frame the line that holds an offset of the text, and no other.
 * @param root The element of values.
 * @param offset The offset, or `undefined` to frame no line.
 */
export function markCurrentLine(root: HTMLElement, offset: number | undefined): void {
	const lines = Array.from(root.children).filter(child => child.classList.contains(VALUE_TEXT_LINE_CLASS));
	const current = offset === undefined ? -1 : getValueTextOf(root).slice(0, offset).split('\n').length - 1;

	lines.forEach((line, index) => line.classList.toggle(CURRENT_LINE_CLASS, index === current));
}

/**
 * The text of a node, without the placeholder of an empty line.
 * @param node The node.
 * @returns The text.
 */
function _textOf(node: Node): string {
	if (node.nodeType === Node.TEXT_NODE) {
		return node.nodeValue ?? '';
	}

	return node instanceof Element && node.tagName === 'BR' ? '' : Array.from(node.childNodes).map(_textOf).join('');
}

/**
 * The offset in the text of values of a position among the nodes of its element.
 * @param root The element.
 * @param node The node of the position.
 * @param offset The offset in the node.
 * @returns The offset in the text.
 */
function _offsetOf(root: HTMLElement, node: Node, offset: number): number {
	const before = root.ownerDocument.createRange();

	before.selectNodeContents(root);
	before.setEnd(node, offset);

	return getValueTextOf(before.cloneContents()).length;
}

/**
 * Where an offset of the text of values stands among the nodes of its element: in a text node of
 * its line, or at the start of an empty line.
 * @param root The element.
 * @param offset The offset.
 * @returns The node and the offset in it.
 */
function _positionAt(root: HTMLElement, offset: number): { node: Node; offset: number } {
	const lines = Array.from(root.children).filter(child => child.tagName === 'DIV');
	let passed = 0;

	for (const line of lines) {
		const length = _textOf(line).length;

		if (offset <= passed + length) {
			return _positionInLine(line, offset - passed);
		}

		passed += length + 1;
	}

	return { node: root, offset: root.childNodes.length };
}

/**
 * Where an offset of the text of a line stands among its text nodes.
 * @param line The line.
 * @param offset The offset in its text.
 * @returns The node and the offset in it.
 */
function _positionInLine(line: Element, offset: number): { node: Node; offset: number } {
	const walker = line.ownerDocument.createTreeWalker(line, NodeFilter.SHOW_TEXT);
	let passed = 0;
	let last: Text | undefined;

	for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
		const length = node.nodeValue?.length ?? 0;

		if (offset <= passed + length) {
			return { node, offset: offset - passed };
		}

		passed += length;
		last = node;
	}

	return last ? { node: last, offset: last.nodeValue?.length ?? 0 } : { node: line, offset: 0 };
}

/**
 * An element of a line of the text of values.
 * @returns The element.
 */
function _lineElement(): HTMLElement {
	const line = document.createElement('div');

	line.className = VALUE_TEXT_LINE_CLASS;

	return line;
}

/**
 * The node of a part of the text: plain text, or a span of the class of its token, a comma muted,
 * a name keeping the IRI it stands for, and a problem underlined with its description.
 * @param segment The part.
 * @returns The node.
 */
function _segmentNode(segment: ManchesterSegment): Node {
	if (!segment.kind && !segment.problem) {
		return document.createTextNode(segment.text);
	}

	const span = document.createElement('span');
	const kind = segment.kind === 'punctuation' && segment.text === ',' ? 'comma' : segment.kind ?? 'text';

	span.className = `manchester-${kind}${segment.problem ? ' has-problem' : ''}`;
	span.textContent = segment.text;

	// A name leads to its resource, which its tooltip and the status line describe.
	if (segment.iri && !segment.problem) {
		const resource = RdfDataFactory.namedNode(segment.iri);
		const attributes: Record<string, string | undefined> = { ...getResourceTooltipAttributes(resource), ...getStatusLineAttributes(resource) };

		span.dataset.iri = segment.iri;

		for (const [name, value] of Object.entries(attributes)) {
			if (value !== undefined) {
				span.setAttribute(name, value);
			}
		}
	}

	if (segment.problem) {
		span.title = segment.problem;
	}

	return span;
}
