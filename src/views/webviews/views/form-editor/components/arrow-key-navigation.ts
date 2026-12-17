import { FormEditorCommand } from '../form-editor-command';
import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { runFormEditorCommand } from '../hooks/use-form-editor-command';

/**
 * The commands the arrows run without a modifier where the caret stands at the edge of its text, as
 * Ctrl and the arrows do anywhere: ↑ and ↓ to the previous or the next row, ← and → between the
 * predicate and the values of a row.
 */
const ARROW_COMMANDS: Readonly<Record<string, FormEditorCommand>> = {
	ArrowUp: 'focusPreviousRow',
	ArrowDown: 'focusNextRow',
	ArrowLeft: 'focusPreviousCell',
	ArrowRight: 'focusNextCell'
};

/**
 * The elements that stand for a block of the list as a whole, as a selected cell does in a notebook:
 * the chevron of a card of the list, and a comment written between resources while it is at rest.
 */
export const BLOCK_STOP_SELECTOR = '.form-block > .resource-card .resource-card-chevron, .form-block.is-comment .comment-body[tabindex="0"]';

/**
 * The commands ↑ and ↓ run on an element that stands for a block, which go to the block before or
 * after it, as ↑ and ↓ go between the cells of a notebook.
 */
const BLOCK_ARROW_COMMANDS: Readonly<Record<string, FormEditorCommand>> = {
	ArrowUp: 'focusPreviousCard',
	ArrowDown: 'focusNextCard'
};

/**
 * What keeps the arrows for itself, though it leaves them to the page: the menus, the annotation
 * picker, the link field of the toolbar of a Markdown text, and the find of the form.
 */
const OWN_ARROWS_SELECTOR = '[role="menu"], .literal-annotation-picker, .markdown-toolbar-link, .search-toolbar';

/**
 * What Alt+↑ and Alt+↓ move: the cards and comments of the list, and the rows of a card, the
 * header of the form included.
 */
const MOVABLE_SELECTOR = '.form-block, .statement-list';

/**
 * The hidden copy of the text of a text area that grows with its text, which wraps as the text area
 * does and tells where its lines are.
 */
const TEXT_COPY_SELECTOR = ':scope > .auto-size-copy';

/**
 * A field the text of which has a caret: an input, a text area, or formatted text.
 */
type TextField = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

/**
 * Move the focus by an arrow without a modifier where the caret stands at the edge of the text that
 * has the focus, or where the focus is on an element without a caret, as a button or a value that only
 * reads: ↑ from the first line of the text and ↓ from the last to the previous or the next row, ← from
 * the start of the text to the predicate of its row and → from the end of a predicate to the values.
 * On an element that stands for a block, ↑ and ↓ go to the block before or after it instead.
 * Inside the text, and where an element acted on the arrow already, the arrow is left alone.
 * @param event The key event.
 * @returns Whether the arrow moved the focus.
 */
export function handleArrowKey(event: KeyboardEvent): boolean {
	const target = event.target;
	const command = (target instanceof Element && target.matches(BLOCK_STOP_SELECTOR) ? BLOCK_ARROW_COMMANDS[event.key] : undefined) ?? ARROW_COMMANDS[event.key];

	if (!command || event.defaultPrevented || event.isComposing || _hasModifier(event) || !(target instanceof HTMLElement)) {
		return false;
	}

	if (target.closest(OWN_ARROWS_SELECTOR) || !_isCaretAtEdge(target, event.key)) {
		return false;
	}

	if (!runFormEditorCommand(command, target)) {
		return false;
	}

	event.preventDefault();

	return true;
}

/**
 * Keep Alt+↑ and Alt+↓ from moving the caret where they move the row or the card that holds the
 * focus, as they move lines in the editor: VS Code runs the move by its keybinding, and the text of
 * the field keeps its caret. The menus, the pickers and the find of the form keep the keys.
 * @param event The key event.
 * @returns Whether the key is a move kept from the text.
 */
export function handleMoveKey(event: KeyboardEvent): boolean {
	const target = event.target;
	const move = FormEditorCommandShortcuts.moveUp.matches(event) || FormEditorCommandShortcuts.moveDown.matches(event);

	if (!move || event.defaultPrevented || !(target instanceof Element) || !target.closest(MOVABLE_SELECTOR) || target.closest(OWN_ARROWS_SELECTOR)) {
		return false;
	}

	event.preventDefault();

	return true;
}

/**
 * Indicate whether a key is pressed with a modifier, which makes an arrow a command of the form or a
 * selection of text.
 * @param event The key event.
 * @returns `true` when Ctrl, Cmd, Alt or Shift is held.
 */
function _hasModifier(event: KeyboardEvent): boolean {
	return event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
}

/**
 * Indicate whether the caret of an element stands at the edge of its text an arrow leaves it by: on
 * the first or the last line for ↑ and ↓, at the start or the end for ← and →. An element without a
 * caret is left by every arrow.
 * @param target The element with the focus.
 * @param key The arrow.
 * @returns `true` when the arrow leaves the text.
 */
function _isCaretAtEdge(target: HTMLElement, key: string): boolean {
	const field = _textFieldOf(target);
	const vertical = key === 'ArrowUp' || key === 'ArrowDown';
	const forward = key === 'ArrowDown' || key === 'ArrowRight';

	if (!field) {
		return true;
	}

	if (field instanceof HTMLInputElement) {
		return vertical || _isAtTextEdge(field, forward);
	}

	if (field instanceof HTMLTextAreaElement) {
		return vertical ? _isOnTextAreaEdgeLine(field, forward) : _isAtTextEdge(field, forward);
	}

	return vertical ? _isOnEditableEdgeLine(field, forward) : _isAtEditableEdge(field, forward);
}

/**
 * The field of text an element with the focus is, or wraps, as a VS Code text field wraps an input.
 * @param target The element with the focus.
 * @returns The field, or `undefined` for an element without a caret.
 */
function _textFieldOf(target: HTMLElement): TextField | undefined {
	const wrapped = (target as HTMLElement & { wrappedElement?: HTMLInputElement | null }).wrappedElement;
	const field = wrapped ?? target;

	if (field instanceof HTMLTextAreaElement) {
		return field;
	}

	if (field instanceof HTMLInputElement) {
		// Only the inputs of text have a caret.
		return field.selectionStart !== null ? field : undefined;
	}

	return field.isContentEditable ? field : undefined;
}

/**
 * Indicate whether the caret of an input or a text area stands at the start or the end of its text,
 * with no text selected.
 * @param field The input or the text area.
 * @param forward `true` for the end, `false` for the start.
 * @returns `true` at the edge.
 */
function _isAtTextEdge(field: HTMLInputElement | HTMLTextAreaElement, forward: boolean): boolean {
	const { selectionStart, selectionEnd, value } = field;

	return selectionStart === selectionEnd && selectionStart === (forward ? value.length : 0);
}

/**
 * Indicate whether the caret of a text area stands on its first or its last line, as the text wraps:
 * the hidden copy of a text area that grows with its text tells where the lines are; without one,
 * only the line breaks of the text do.
 * @param field The text area.
 * @param forward `true` for the last line, `false` for the first.
 * @returns `true` on that line.
 */
function _isOnTextAreaEdgeLine(field: HTMLTextAreaElement, forward: boolean): boolean {
	const offset = forward ? field.selectionEnd : field.selectionStart;
	const copy = field.parentElement?.querySelector<HTMLElement>(TEXT_COPY_SELECTOR);

	if (field.value === '') {
		return true;
	}

	if (!copy) {
		return forward ? !field.value.includes('\n', offset) : !field.value.slice(0, offset).includes('\n');
	}

	return _isOnEdgeLine(copy, _rangeAt(copy, offset), forward);
}

/**
 * Indicate whether the caret of formatted text stands at the start or the end of the text, with no
 * text selected.
 * @param field The element of the formatted text.
 * @param forward `true` for the end, `false` for the start.
 * @returns `true` at the edge.
 */
function _isAtEditableEdge(field: HTMLElement, forward: boolean): boolean {
	const caret = _caretRangeIn(field, forward);

	if (!caret || !window.getSelection()?.isCollapsed) {
		return false;
	}

	const rest = document.createRange();

	rest.selectNodeContents(field);

	if (forward) {
		rest.setStart(caret.endContainer, caret.endOffset);
	} else {
		rest.setEnd(caret.startContainer, caret.startOffset);
	}

	return rest.toString() === '';
}

/**
 * Indicate whether the caret of formatted text stands on its first or its last line.
 * @param field The element of the formatted text.
 * @param forward `true` for the last line, `false` for the first.
 * @returns `true` on that line.
 */
function _isOnEditableEdgeLine(field: HTMLElement, forward: boolean): boolean {
	const caret = _caretRangeIn(field, forward);

	return caret !== undefined && _isOnEdgeLine(field, caret, forward);
}

/**
 * The caret of the selection in an element: the start of the selection going back, its end going
 * forward.
 * @param field The element.
 * @param forward Whether the caret goes forward.
 * @returns The caret as a collapsed range, or `undefined` where the selection is not in the element.
 */
function _caretRangeIn(field: HTMLElement, forward: boolean): Range | undefined {
	const selection = window.getSelection();

	if (!selection || selection.rangeCount === 0 || !field.contains(selection.anchorNode)) {
		return undefined;
	}

	const caret = selection.getRangeAt(0).cloneRange();

	caret.collapse(!forward);

	return caret;
}

/**
 * Indicate whether a caret stands on the first or the last line of the text of an element: the
 * middle of the caret is above the bottom of the first line, or below the top of the last.
 * @param container The element.
 * @param caret The caret as a collapsed range.
 * @param forward `true` for the last line, `false` for the first.
 * @returns `true` on that line; an element without text has only the one line.
 */
function _isOnEdgeLine(container: HTMLElement, caret: Range, forward: boolean): boolean {
	const line = _edgeLineOf(container, forward);
	const caretBox = _caretBoxOf(caret);

	if (!line || !caretBox) {
		return true;
	}

	const middle = caretBox.top + caretBox.height / 2;

	return forward ? middle > line.top : middle < line.bottom;
}

/**
 * The box of the first or the last line of the text of an element.
 * @param container The element.
 * @param last `true` for the last line, `false` for the first.
 * @returns The box, or `undefined` for an element without text.
 */
function _edgeLineOf(container: HTMLElement, last: boolean): DOMRect | undefined {
	const texts = _textNodesOf(container);
	const text = last ? texts[texts.length - 1] : texts[0];

	if (!text) {
		return undefined;
	}

	const range = document.createRange();

	range.selectNodeContents(text);

	const boxes = range.getClientRects();

	return last ? boxes[boxes.length - 1] : boxes[0];
}

/**
 * The box of a caret: that of the collapsed range, else that of the element it stands in, as in an
 * empty paragraph, where the range has none.
 * @param caret The caret as a collapsed range.
 * @returns The box, or `undefined` where the caret is in no element.
 */
function _caretBoxOf(caret: Range): DOMRect | undefined {
	const box = caret.getClientRects()[0];

	if (box) {
		return box;
	}

	const node = caret.startContainer;
	const element = node instanceof Element ? node.childNodes[caret.startOffset] ?? node : node.parentElement;

	return element instanceof Element ? element.getBoundingClientRect() : undefined;
}

/**
 * A collapsed range at a place in the text of an element, counted in characters.
 * @param container The element.
 * @param offset The place.
 * @returns The range; at the end of the text for a place past it.
 */
function _rangeAt(container: HTMLElement, offset: number): Range {
	const range = document.createRange();
	let remaining = offset;

	for (const text of _textNodesOf(container)) {
		if (remaining <= text.data.length) {
			range.setStart(text, remaining);

			return range;
		}

		remaining -= text.data.length;
	}

	range.selectNodeContents(container);
	range.collapse(false);

	return range;
}

/**
 * The nodes of text in an element that hold text, in the order of the document.
 * @param container The element.
 * @returns The nodes.
 */
function _textNodesOf(container: HTMLElement): Text[] {
	const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
	const texts: Text[] = [];

	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if ((node as Text).data.length > 0) {
			texts.push(node as Text);
		}
	}

	return texts;
}
