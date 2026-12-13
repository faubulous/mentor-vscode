import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getPillLabel, ManchesterPiece } from '../state/manchester-expressions';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { getResourceTooltipAttributes } from './resource-tooltip';

/**
 * The attribute a pill keeps the name it stands for in, which the text of the field writes.
 */
const NAME_ATTRIBUTE = 'data-manchester-name';

/**
 * A character a name is written with, which a name or text next to it would run into.
 */
const NAME_CHARACTER = /[\p{L}\p{N}_'<>:-]/u;

/**
 * Show the parts of a Manchester text in the element of its field, which the user types into: each
 * pill as an element the caret steps over and Backspace removes whole, and the text highlighted by
 * its tokens. What the element showed before is replaced.
 * @param root The element of the field.
 * @param text The text.
 * @param pieces The parts of the text.
 */
export function renderManchesterContent(root: HTMLElement, text: string, pieces: readonly ManchesterPiece[]): void {
	const nodes = pieces.map(piece => piece.kind === 'pill' ? _pillOf(piece, text.slice(piece.start, piece.end)) : _textOf(piece.segment.text, piece.segment.kind, piece.segment.problem));

	root.replaceChildren(...nodes);
}

/**
 * The text of the element of a field, as the user edited it: its text, with each pill written as
 * its name, set apart by a space from a name or text it would run into.
 * @param root The element, or a part of it.
 * @returns The text.
 */
export function getEditableText(root: Node): string {
	let text = '';
	let afterPill = false;

	const append = (part: string, pill: boolean): void => {
		const boundary = (pill || afterPill) && text !== '' && part !== '';

		if (boundary && NAME_CHARACTER.test(text[text.length - 1]) && NAME_CHARACTER.test(part[0])) {
			text += ' ';
		}

		text += part;
		afterPill = pill;
	};

	const visit = (node: Node): void => {
		if (node.nodeType === Node.TEXT_NODE) {
			append(node.nodeValue ?? '', false);
		} else if (node instanceof Element && node.hasAttribute(NAME_ATTRIBUTE)) {
			append(node.getAttribute(NAME_ATTRIBUTE) ?? '', true);
		} else {
			node.childNodes.forEach(visit);
		}
	};

	root.childNodes.forEach(visit);

	return text;
}

/**
 * A selection in the text of the element of a field, by the offsets of where it was started and
 * where it ends, the caret; the same for a caret without a selection.
 */
export interface EditableSelection {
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
 * The selection in the text of the element of a field, as {@link getEditableText} writes the text.
 * @param root The element.
 * @returns The selection, or `undefined` where it is not in the element.
 */
export function getEditableSelection(root: HTMLElement): EditableSelection | undefined {
	const selection = root.ownerDocument.getSelection();

	if (!selection || selection.rangeCount === 0 || !root.contains(selection.focusNode) || !root.contains(selection.anchorNode)) {
		return undefined;
	}

	return { anchor: _offsetOf(root, selection.anchorNode!, selection.anchorOffset), focus: _offsetOf(root, selection.focusNode!, selection.focusOffset) };
}

/**
 * Select in the text of the element of a field, or put the caret there: in its text, or before or
 * after a pill, which it never stands in.
 * @param root The element.
 * @param selection The selection.
 */
export function setEditableSelection(root: HTMLElement, selection: EditableSelection): void {
	const anchor = _positionAt(root, selection.anchor);
	const focus = _positionAt(root, selection.focus);

	root.ownerDocument.getSelection()?.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
}

/**
 * The offset of a pill in the text of the element of a field.
 * @param root The element.
 * @param pill The pill.
 * @returns The offsets of its start and its end.
 */
export function getPillRange(root: HTMLElement, pill: Element): { start: number; end: number } {
	const parent = pill.parentNode!;
	const start = _offsetOf(root, parent, Array.prototype.indexOf.call(parent.childNodes, pill));
	const name = pill.getAttribute(NAME_ATTRIBUTE) ?? '';

	return { start, end: start + name.length };
}

/**
 * The pill an element is in, if any.
 * @param element The element.
 * @returns The pill, or `null`.
 */
export function getPillOf(element: EventTarget | null): Element | null {
	return element instanceof Element ? element.closest(`[${NAME_ATTRIBUTE}]`) : null;
}

/**
 * The offset in the text of the element of a field of a position among its nodes.
 * @param root The element.
 * @param node The node of the position.
 * @param offset The offset in the node.
 * @returns The offset in the text.
 */
function _offsetOf(root: HTMLElement, node: Node, offset: number): number {
	const before = root.ownerDocument.createRange();

	before.selectNodeContents(root);
	before.setEnd(node, offset);

	return getEditableText(before.cloneContents()).length;
}

/**
 * Where an offset of the text of the element of a field stands among its nodes.
 * @param root The element.
 * @param offset The offset.
 * @returns The node and the offset in it.
 */
function _positionAt(root: HTMLElement, offset: number): { node: Node; offset: number } {
	let passed = 0;

	for (const [index, child] of Array.from(root.childNodes).entries()) {
		const isPill = child instanceof Element && child.hasAttribute(NAME_ATTRIBUTE);
		const length = isPill ? (child.getAttribute(NAME_ATTRIBUTE) ?? '').length : (child.textContent ?? '').length;

		if (offset <= passed + length) {
			if (isPill) {
				return { node: root, offset: offset === passed ? index : index + 1 };
			}

			const text = child.nodeType === Node.TEXT_NODE ? child : child.firstChild;

			return text ? { node: text, offset: offset - passed } : { node: root, offset: index };
		}

		passed += length;
	}

	return { node: root, offset: root.childNodes.length };
}

/**
 * The pill of a name: the label of its resource, as a resource value shows it, an element the
 * caret steps over that keeps the name it stands for.
 * @param piece The part of the text the name is.
 * @param name The name as the text writes it.
 * @returns The pill.
 */
function _pillOf(piece: Extract<ManchesterPiece, { kind: 'pill' }>, name: string): HTMLElement {
	const pill = document.createElement('span');
	const label = document.createElement('span');
	const term = RdfDataFactory.namedNode(piece.token.iri!);

	pill.className = `resource-value manchester-pill${piece.token.iconName ? '' : ' is-new'}${piece.problem ? ' has-problem' : ''}`;
	pill.setAttribute('contenteditable', 'false');
	pill.setAttribute(NAME_ATTRIBUTE, name);

	for (const [attribute, value] of Object.entries({ ...getResourceTooltipAttributes(term), ...getStatusLineAttributes(term) })) {
		pill.setAttribute(attribute, value);
	}

	if (piece.problem) {
		pill.title = piece.problem;
	}

	label.className = 'resource-value-label';
	label.textContent = getPillLabel(piece.token, name);
	pill.append(label);

	return pill;
}

/**
 * The text of a part of a Manchester text, in an element of the class of its token where it
 * belongs to one or a problem is at it.
 * @param text The text.
 * @param kind What the token it belongs to is.
 * @param problem The description of the problem at it.
 * @returns The node.
 */
function _textOf(text: string, kind: string | undefined, problem: string | undefined): Node {
	if (!kind && !problem) {
		return document.createTextNode(text);
	}

	const span = document.createElement('span');

	span.className = `manchester-${kind ?? 'text'}${problem ? ' has-problem' : ''}`;
	span.textContent = text;

	if (problem) {
		span.title = problem;
	}

	return span;
}
