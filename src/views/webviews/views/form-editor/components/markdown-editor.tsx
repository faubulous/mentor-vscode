import { KeyboardEvent, ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { defaultValueCtx, Editor, editorViewCtx, editorViewOptionsCtx, preserveSourceCtx, remarkStringifyOptionsCtx, rootCtx } from '@milkdown/kit/core';
import { commonmark, headingKeymap, wrapInHeadingInputRule } from '@milkdown/kit/preset/commonmark';
import { history } from '@milkdown/kit/plugin/history';
import { listener, listenerConfigCtx, listenerCtx } from '@milkdown/kit/plugin/listener';
import { Selection, TextSelection } from '@milkdown/kit/prose/state';
import { EditorView } from '@milkdown/kit/prose/view';
import { markdownPlaceholder, plainTextPaste, selectionToolbar, SelectionToolbarSetup } from './markdown-editor-plugins';
import { MarkdownToolbar } from './markdown-toolbar';

/**
 * Where the caret goes as the editor opens: at a point of the text, as where it was clicked, or
 * at its end.
 */
export type MarkdownCaret = { x: number; y: number } | 'end';

/**
 * How the editing of a text ends by a key: written as it is, written and left for the block it
 * stands in, or written and gone on from.
 */
export type MarkdownEditorFinish = 'commit' | 'leave' | 'goOn';

/**
 * Properties of the {@link MarkdownEditor} component.
 */
export interface MarkdownEditorProps {
	/**
	 * The Markdown text the editor opens with.
	 */
	text: string;

	/**
	 * The accessible name of the text.
	 */
	label: string;

	/**
	 * The text an empty editor shows.
	 */
	placeholder: string;

	/**
	 * Where the caret goes as the editor opens.
	 */
	caret: MarkdownCaret;

	/**
	 * The class name of the text, which gives it the look of the text it edits.
	 */
	className: string;

	/**
	 * Whether the text takes headings: `#` at the start of a line, the keys of the levels and the
	 * buttons of the toolbar make them. Headings the text has are shown either way. Taken when
	 * absent.
	 */
	headings?: boolean;

	/**
	 * What is shown until the editor is drawn: the text as it is shown at rest, so that nothing
	 * moves as the editor takes its place.
	 */
	fallback: ReactNode;

	/**
	 * Called with the Markdown text whenever it changes, without the white space the editor ends it
	 * with.
	 * @param text The text.
	 */
	onChange: (text: string) => void;

	/**
	 * Called as a key ends the editing: Ctrl+Enter writes the text, Escape writes it and leaves it
	 * for its block, as in a notebook, and Shift+Enter writes it and goes on.
	 * @param finish How the editing ends.
	 */
	onFinish: (finish: MarkdownEditorFinish) => void;
}

/**
 * Edit a Markdown text as formatted text, in place of the text shown at rest and in its look:
 * `#`, `##` and `###` at the start of a line make a heading, `-` a list, and `**bold**`, `*italic*`
 * and `` `code` `` turn into their formatting as they are closed; Ctrl+B, Ctrl+I and Ctrl+E toggle
 * bold, italic and code, as the toolbar over selected text does, which also links it. Pasted text comes in as plain text. Enter breaks a paragraph and goes no further, while
 * the keys of {@link MarkdownEditorProps.onFinish} end the editing. Blocks of the text that are not
 * edited keep the Markdown they were written in.
 * @param props The text and what the editing reports.
 * @returns The editor.
 */
export function MarkdownEditor({ text, label, placeholder, caret, className, headings = true, fallback, onChange, onFinish }: MarkdownEditorProps): React.JSX.Element {
	const rootRef = useRef<HTMLDivElement>(null);
	const toolbarRootRef = useRef<HTMLDivElement>(null);
	const onChangeRef = useRef(onChange);
	const [created, setCreated] = useState<CreatedEditor>();
	const [toolbar] = useState(_createToolbarElement);
	const [, setRevision] = useState(0);
	const [hides, setHides] = useState(0);

	onChangeRef.current = onChange;

	// The editor is made once, with the text it opens with.
	useEffect(() => {
		const root = rootRef.current;
		const toolbarRoot = toolbarRootRef.current;

		if (!root || !toolbarRoot) {
			return;
		}

		let disposed = false;
		const toolbarSetup: SelectionToolbarSetup = {
			content: toolbar,
			root: toolbarRoot,
			onUpdate: () => setRevision(revision => revision + 1),
			onHide: () => setHides(count => count + 1)
		};
		const editor = _createEditor(root, { text, label, placeholder, className, headings, toolbar: toolbarSetup }, markdown => onChangeRef.current(markdown));
		const creation = editor.create().then(() => {
			if (!disposed) {
				setCreated({ editor, view: editor.ctx.get(editorViewCtx) });
			}
		});

		return () => {
			disposed = true;
			void creation.then(() => editor.destroy());
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// The caret goes where it was asked once the editor stands where the text at rest stood.
	useLayoutEffect(() => {
		if (created) {
			_placeCaret(created.view, caret);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [created]);

	const handleKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>): void => {
		// The keys of the field of a link address in the toolbar stay with the field.
		if (event.target instanceof Node && toolbar.contains(event.target)) {
			return;
		}

		const finish = event.nativeEvent.isComposing ? undefined : _finishOf(event);

		if (finish) {
			event.preventDefault();
			event.stopPropagation();
			onFinish(finish);
		} else if (event.key === 'Enter' && event.altKey) {
			// Alt+Enter goes on to the form, whose command adds a property after the field.
			event.preventDefault();
		}
	};

	// Enter breaks a paragraph, and does not write the row the text stands in.
	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.key === 'Enter' && !event.altKey) {
			event.stopPropagation();
		}
	};

	return (
		<div className="markdown-editor" onKeyDownCapture={handleKeyDownCapture} onKeyDown={handleKeyDown}>
			{!created && fallback}
			<div ref={rootRef} className="markdown-editor-root" />
			<div ref={toolbarRootRef} className="markdown-toolbar-root" />
			{created && createPortal(<MarkdownToolbar editor={created.editor} view={created.view} headings={headings} hides={hides} />, toolbar)}
		</div>
	);
}

/**
 * An editor that is created, and its view.
 */
interface CreatedEditor {
	/**
	 * The editor.
	 */
	editor: Editor;

	/**
	 * The view of the editor.
	 */
	view: EditorView;
}

/**
 * What the editor is made with.
 */
interface EditorSetup {
	/**
	 * The text it opens with.
	 */
	text: string;

	/**
	 * The accessible name of the text.
	 */
	label: string;

	/**
	 * The text it shows while empty.
	 */
	placeholder: string;

	/**
	 * The class name of the text.
	 */
	className: string;

	/**
	 * Whether the text takes headings.
	 */
	headings: boolean;

	/**
	 * The toolbar over the selected text.
	 */
	toolbar: SelectionToolbarSetup;
}

/**
 * Make the editor of a Markdown text: CommonMark with its input rules and keys, its history,
 * plain-text paste, a placeholder and a toolbar over the selected text, writing lists with `-` and
 * reporting each change at once.
 * @param root The element the editor is drawn into.
 * @param setup What the editor is made with.
 * @param onChange Called with the Markdown text whenever it changes.
 * @returns The editor, not created yet.
 */
function _createEditor(root: HTMLElement, setup: EditorSetup, onChange: (text: string) => void): Editor {
	return Editor.make()
		.config(ctx => {
			ctx.set(rootCtx, root);
			ctx.set(defaultValueCtx, setup.text);
			ctx.set(preserveSourceCtx, true);
			ctx.update(remarkStringifyOptionsCtx, options => ({ ...options, bullet: '-' as const }));
			ctx.update(editorViewOptionsCtx, options => ({
				...options,
				attributes: { class: setup.className, role: 'textbox', 'aria-multiline': 'true', 'aria-label': setup.label, tabindex: '-1' }
			}));
			// Each change is reported as it is made, so the keys and the focus leaving that end the editing find the text written.
		ctx.set(listenerConfigCtx, { debounce: 0 });
		ctx.get(listenerCtx).markdownUpdated((_ctx, markdown) => onChange(markdown.replace(/\s+$/, '')));
		})
		.use(setup.headings ? commonmark : _withoutHeadings(commonmark))
		.use(history)
		.use(listener)
		.use(markdownPlaceholder(setup.placeholder))
		.use(plainTextPaste())
		.use(selectionToolbar(setup.toolbar));
}

/**
 * The plugins of CommonMark without those that make headings: the input rule of `#` at the start
 * of a line and the keys of the levels. The schema keeps headings, so a text that has them shows
 * them.
 * @param plugins The plugins of CommonMark.
 * @returns The plugins.
 */
function _withoutHeadings(plugins: typeof commonmark): typeof commonmark {
	const left: readonly unknown[] = [wrapInHeadingInputRule, headingKeymap.ctx, headingKeymap.shortcuts];

	return plugins.filter(plugin => !left.includes(plugin));
}

/**
 * Make the element of the toolbar over the selected text, which the editor shows and hides.
 * @returns The element.
 */
function _createToolbarElement(): HTMLDivElement {
	const element = document.createElement('div');

	element.className = 'markdown-toolbar';
	element.setAttribute('role', 'toolbar');
	element.setAttribute('aria-label', 'Formatting');

	return element;
}

/**
 * Put the focus into the editor with the caret where it was asked: at the position of a point of
 * the text, else at the end.
 * @param view The view of the editor.
 * @param caret Where the caret goes.
 */
function _placeCaret(view: EditorView, caret: MarkdownCaret): void {
	const doc = view.state.doc;
	const at = caret === 'end' ? undefined : view.posAtCoords({ left: caret.x, top: caret.y });
	const selection = at ? TextSelection.near(doc.resolve(at.pos)) : Selection.atEnd(doc);

	view.dispatch(view.state.tr.setSelection(selection));
	view.focus();
}

/**
 * How a key ends the editing, if it does: Escape leaves it for the block, Ctrl+Enter (⌘Enter)
 * writes the text, and Shift+Enter writes it and goes on.
 * @param event The key.
 * @returns How the editing ends, or `undefined` for another key.
 */
function _finishOf(event: KeyboardEvent): MarkdownEditorFinish | undefined {
	if (event.key === 'Escape') {
		return 'leave';
	}

	if (event.key !== 'Enter' || event.altKey) {
		return undefined;
	}

	if (event.ctrlKey || event.metaKey) {
		return 'commit';
	}

	return event.shiftKey ? 'goOn' : undefined;
}
