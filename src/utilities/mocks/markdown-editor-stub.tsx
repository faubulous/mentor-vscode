import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import type { MarkdownEditorFinish, MarkdownEditorProps } from '@src/views/webviews/views/form-editor/components/markdown-editor';

/**
 * A stand-in for the Markdown editor in jsdom, which draws no layout for ProseMirror to work in: a
 * text area holding the Markdown text, with the focus as it opens, reporting the changes and the
 * keys that end the editing as the editor does. Tests that run in jsdom replace the editor with it:
 * `vi.mock('@src/views/webviews/views/form-editor/components/markdown-editor', () => import('@src/utilities/mocks/markdown-editor-stub'))`.
 * @param props The props of the editor.
 * @returns The text area.
 */
export function MarkdownEditor({ text, label, onChange, onFinish }: MarkdownEditorProps): React.JSX.Element {
	const [value, setValue] = useState(text);
	const ref = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		ref.current?.focus();
	}, []);

	const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
		const finish = _finishOf(event);

		if (finish) {
			event.preventDefault();
			event.stopPropagation();
			onFinish(finish);
		} else if (event.key === 'Enter' && !event.altKey) {
			event.stopPropagation();
		}
	};

	return (
		<textarea
			ref={ref}
			className="markdown-text"
			aria-label={label}
			value={value}
			onChange={event => {
				setValue(event.currentTarget.value);
				onChange(event.currentTarget.value);
			}}
			onKeyDown={handleKeyDown}
		/>
	);
}

/**
 * How a key ends the editing, as the editor tells it.
 * @param event The key.
 * @returns How the editing ends, or `undefined` for another key.
 */
function _finishOf(event: KeyboardEvent): MarkdownEditorFinish | undefined {
	if (event.key === 'Escape') {
		return 'cancel';
	}

	if (event.key !== 'Enter' || event.altKey) {
		return undefined;
	}

	return event.ctrlKey || event.metaKey ? 'commit' : event.shiftKey ? 'goOn' : undefined;
}
