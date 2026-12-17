import { FocusEvent, KeyboardEvent, MouseEvent, RefObject, useRef, useState } from 'react';
import { MarkdownContent } from './markdown-content';
import { leaveToCard } from './row-focus';
import { MarkdownCaret, MarkdownEditor, MarkdownEditorFinish } from './markdown-editor';

/**
 * Properties of the {@link MarkdownLiteralText} component.
 */
export interface MarkdownLiteralTextProps {
	/**
	 * The accessible name of the text.
	 */
	label: string;

	/**
	 * The Markdown text of the literal.
	 */
	text: string;

	/**
	 * What an empty text shows.
	 */
	placeholder: string;

	/**
	 * The text the find of the form looks for, whose matches are marked while the text is at rest.
	 */
	highlight?: string;

	/**
	 * The element of the text, which opens the editor as it takes the focus.
	 */
	textRef: RefObject<HTMLDivElement | null>;

	/**
	 * Called with the text as it is typed.
	 */
	onInput: (text: string) => void;

	/**
	 * Called as Ctrl+Enter or Shift+Enter finish the value.
	 */
	onFinish: () => void;

	/**
	 * Called as Backspace removes an empty value.
	 */
	onRemove: () => void;
}

/**
 * The text of a literal whose property takes Markdown: rendered from its Markdown at rest, and
 * edited as formatted text as it takes the focus, with the caret where it was clicked, or at the
 * end where the keyboard brought the focus. Nothing moves as the editor takes the place of the text
 * at rest. A value takes no headings: its toolbar offers bold, italic, code and links. What is typed
 * is handed over as it is typed, as the text of any literal is, and the row writes it as the focus
 * leaves the row. Ctrl+Enter and Shift+Enter finish the value, Escape leaves it for the field of a
 * new value, and Backspace removes it while it is empty.
 * @param props The text and what the editing reports.
 * @returns The text.
 */
export function MarkdownLiteralText({ label, text, placeholder, highlight, textRef, onInput, onFinish, onRemove }: MarkdownLiteralTextProps): React.JSX.Element {
	const [caret, setCaret] = useState<MarkdownCaret>();
	const pressed = useRef<{ x: number; y: number }>(undefined);
	const editing = caret !== undefined;
	const rest = text === ''
		? <span className="markdown-literal-placeholder">{placeholder}</span>
		: <div className="markdown-text"><MarkdownContent text={text} highlight={highlight} /></div>;

	// The point a press of the pointer starts at, which the focus it gives the text opens the editor at.
	const handleMouseDown = (event: MouseEvent<HTMLDivElement>): void => {
		if (!editing) {
			pressed.current = { x: event.clientX, y: event.clientY };
		}
	};

	const handleFocus = (event: FocusEvent<HTMLDivElement>): void => {
		if (!editing && event.target === event.currentTarget) {
			setCaret(pressed.current ?? 'end');
		}

		pressed.current = undefined;
	};

	// A link in the text is followed from the editor, not from the text at rest a click opens.
	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		if (event.target instanceof Element && event.target.closest('a')) {
			event.preventDefault();
		}
	};

	const handleBlur = (event: FocusEvent<HTMLDivElement>): void => {
		const next = event.relatedTarget;

		if (editing && !(next instanceof Node && event.currentTarget.contains(next))) {
			setCaret(undefined);
		}
	};

	const handleKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.key === 'Backspace' && text === '' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
			event.preventDefault();
			event.stopPropagation();
			onRemove();
		}
	};

	const finish = (how: MarkdownEditorFinish): void => {
		if (how !== 'leave') {
			onFinish();
		} else if (textRef.current) {
			leaveToCard(textRef.current);
		}
	};

	return (
		<div
			ref={textRef}
			className="literal-field-input literal-markdown"
			role={editing ? undefined : 'textbox'}
			aria-multiline={editing ? undefined : true}
			aria-label={editing ? undefined : label}
			tabIndex={editing ? -1 : 0}
			onMouseDown={handleMouseDown}
			onFocus={handleFocus}
			onClick={handleClick}
			onBlur={handleBlur}
			onKeyDownCapture={handleKeyDownCapture}
		>
			{editing
				? <MarkdownEditor text={text} label={label} placeholder={placeholder} caret={caret} className="markdown-text" headings={false} fallback={rest} onChange={onInput} onFinish={finish} />
				: rest}
		</div>
	);
}
