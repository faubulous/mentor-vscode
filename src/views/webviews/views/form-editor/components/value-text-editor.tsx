import { CSSProperties, useId } from 'react';
import { ClassExpressionKind, TermSearchTargetType } from '../form-editor-model';
import { ValueStarts, ValueTextEntry, useValueTextEditor } from '../hooks/use-value-text-editor';
import { EditedRow } from './edited-row';
import { ManchesterCompletionList } from './manchester-completion-list';

/**
 * The hint of the kind of the values at the end of the line that holds the caret, as the content
 * of the style that shows it.
 */
const RANGE_HINT_STYLE = { '--value-text-hint': '"resource"' } as CSSProperties;

/**
 * Properties of the {@link ValueTextEditor} component.
 */
export interface ValueTextEditorProps {
	/**
	 * The values the text shows, in order.
	 */
	entries: readonly ValueTextEntry[];

	/**
	 * Whether the row takes class expressions or data ranges; none for names only.
	 */
	kind: ClassExpressionKind | undefined;

	/**
	 * The row.
	 */
	edited: EditedRow;

	/**
	 * The type of terms offered where the row takes names only: classes for the types of a resource,
	 * resources otherwise.
	 */
	namesOf?: TermSearchTargetType;

	/**
	 * What `[` and `"` typed where a value is to start start, where the row takes them.
	 */
	starts?: ValueStarts;

	/**
	 * Whether the line that holds the caret shows the hint of the kind of the values; the row of
	 * the types of a resource shows none.
	 */
	hinted?: boolean;
}

/**
 * The values of an edited row that are resources or expressions, as one small text editor: the
 * values in the Manchester syntax, separated by commas, on one line, or each on a line of its own
 * once one is an expression. It is always an editor: a click places the caret, the line that holds
 * it is framed while the editor has the focus, with the hint of the kind of the values at its end,
 * and the names that may be written at the caret are offered under it.
 * @param props The values and the row.
 * @returns The editor.
 */
export function ValueTextEditor({ entries, kind, edited, namesOf, starts, hinted = true }: ValueTextEditorProps): React.JSX.Element {
	const editing = useValueTextEditor(entries, kind, edited, namesOf, starts);
	const listId = useId();
	const { completions, handlers } = editing;
	const listed = completions.items.length > 0;
	const classes = ['value-text', 'value-text-editor', 'input-field', ...(editing.rows ? ['is-rows'] : []), ...(editing.empty ? ['is-empty'] : [])];

	return (
		<>
			<div
				ref={editing.rootRef}
				className={classes.join(' ')}
				contentEditable={editing.readOnly ? false : 'plaintext-only'}
				suppressContentEditableWarning
				role="textbox"
				tabIndex={0}
				aria-label="Values"
				aria-multiline={editing.rows}
				aria-readonly={editing.readOnly}
				aria-autocomplete="list"
				aria-expanded={listed}
				aria-controls={listed ? listId : undefined}
				aria-activedescendant={listed ? `${listId}-${completions.active}` : undefined}
				style={hinted ? RANGE_HINT_STYLE : undefined}
				data-placeholder={editing.readOnly ? 'Pick a property first' : undefined}
				spellCheck={false}
				onInput={event => !(event.nativeEvent as InputEvent).isComposing && handlers.onInput()}
				onCompositionEnd={handlers.onInput}
				onKeyDown={handlers.onKeyDown}
				onFocus={handlers.onFocus}
				onBlur={handlers.onBlur}
				onMouseDown={handlers.onMouseDown}
				onPaste={handlers.onPaste}
				onDrop={event => event.preventDefault()}
			/>
			{listed && <ManchesterCompletionList id={listId} items={completions.items} active={completions.active} onActivate={completions.setActive} onPick={editing.pick} />}
		</>
	);
}
