import { FocusEvent, KeyboardEvent, MouseEvent, useEffect, useRef, useState } from 'react';
import { useCommentEditor } from '../hooks/use-comment-editor';
import { useMenu } from '../hooks/use-menu';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { FormEditorCommand } from '../form-editor-command';
import { CommentMenu } from './comment-menu';
import { RowGrip } from './row-grip';
import { RowRemoveButton } from './row-remove-button';
import type { ValueCommentMoves } from '../hooks/use-value-comment-moves';
import { focusRowField, getAddPropertyFieldOf } from './row-focus';
import { CommentEditorData, CommentTarget } from '../state/comment-editor';
import { getEditProblemMessage } from './edit-problem-message';
import { CommentMarkdown } from './comment-markdown';
import { MarkdownCaret, MarkdownEditor, MarkdownEditorFinish } from './markdown-editor';
import { RowError } from './row-error';

/**
 * What the accessible name of a comment being edited adds to the name of the comment: how its text
 * is written and the keys that render it.
 */
const EDITING_HINT = 'Markdown. Ctrl or Cmd plus Enter to finish, Esc to cancel.';

/**
 * The accessible name of a comment being edited: the name of the comment, how its text is written
 * and the keys that render it.
 * @param label The accessible name of the comment.
 * @returns The name.
 */
export function getCommentEditingLabel(label: string): string {
	return `${label}, ${EDITING_HINT}`;
}

/**
 * Properties of the {@link CommentField} component.
 */
export interface CommentFieldProps extends CommentEditorData {
	/**
	 * The comment and the edit that writes it, where the form knows it and can write it.
	 */
	target?: CommentTarget;

	/**
	 * The class name that gives the comment its look where it stands.
	 */
	className: string;

	/**
	 * The accessible name of the comment.
	 */
	label: string;

	/**
	 * Whether the comment opens for editing, with the focus, when it appears, as a comment just
	 * asked for does.
	 */
	autoFocus?: boolean;

	/**
	 * Called when the focus leaves the text of the comment, after what was typed is handed over to
	 * be written.
	 */
	onLeave?: () => void;

	/**
	 * Move the comment one place up among the blocks of the form, where it can move there.
	 */
	onMoveUp?: () => void;

	/**
	 * Move the comment one place down among the blocks of the form, where it can move there.
	 */
	onMoveDown?: () => void;

	/**
	 * The grip that drags the comment onto another value, where it moves so; ↑ and ↓ on the grip
	 * move it as Move up and Move down do.
	 */
	grip?: ValueCommentMoves['grip'];

	/**
	 * Move the focus on from a comment that was removed, or that Shift+Enter finished, where the
	 * comment stands in no row or card that gives it a place to go.
	 */
	onGoOn?: () => void;

	/**
	 * Whether the comment shows an × at the end of its line, in the gutter where the rows of its card
	 * show theirs.
	 */
	removable?: boolean;

	/**
	 * Whether the comment stands on its own between the cards, where the keys stay with its text
	 * while it is edited: Ctrl+↑ and Ctrl+↓, the moves and Remove act on no block then.
	 */
	standalone?: boolean;
}

/**
 * The commands a comment standing on its own keeps from the list of the blocks while it is edited.
 */
const BLOCK_COMMANDS: readonly FormEditorCommand[] = ['focusPreviousRow', 'focusNextRow', 'focusPreviousCard', 'focusNextCard', 'moveUp', 'moveDown', 'remove'];

/**
 * The text an empty comment shows while it is edited.
 */
const PLACEHOLDER = 'Write a comment. Markdown works: # heading, bold, - list';

/**
 * A comment of the document, rendered from its Markdown, and where the form can write the document,
 * edited in place as formatted text: a click puts the caret where it was clicked, Enter on the
 * comment at the end of its text. Nothing moves as the editor takes the place of the text at rest.
 * Leaving the comment and Ctrl+Enter write what was typed, an empty text removing the comment;
 * Escape gives it up. After both keys the comment keeps the focus; Shift+Enter writes the text and
 * goes on. Its ⋮ menu stays at hand while it is edited, and its moves write the text first.
 * @param props The comment and where it stands.
 * @returns The comment.
 */
export function CommentField({ target, className, label, autoFocus = false, onLeave, onMoveUp, onMoveDown, grip, onGoOn, removable = false, standalone = false, ...data }: CommentFieldProps): React.JSX.Element {
	const { editor, state } = useCommentEditor(target, data);
	const [caret, setCaret] = useState<MarkdownCaret | undefined>(autoFocus ? 'end' : undefined);
	const editing = caret !== undefined;
	const open = useRef(editing);
	const bodyRef = useRef<HTMLDivElement>(null);
	const fieldRef = useRef<HTMLDivElement>(null);
	const after = useRef<'focus' | 'goOn'>(undefined);
	const menu = useMenu();
	const text = state?.text ?? data.lines.join('\n');

	open.current = editing;

	const removeComment = (): void => {
		editor?.input('');
		editor?.leave();

		if (open.current) {
			open.current = false;
			setCaret(undefined);
			onLeave?.();
		}

		_goOnFrom(fieldRef.current, onGoOn);
	};

	useFormEditorCommand(fieldRef, editor ? (command: FormEditorCommand): boolean => {
		if (standalone && editing && BLOCK_COMMANDS.includes(command)) {
			return true;
		}

		return _runCommentCommand(command, { menu, removeComment, onMoveUp, onMoveDown });
	} : undefined);

	// A comment asked for while it is shown opens for editing too.
	useEffect(() => {
		if (autoFocus) {
			setCaret('end');
		}
	}, [autoFocus]);

	// The comment takes the focus back where a key closed its text, or the focus goes on from it.
	useEffect(() => {
		const next = after.current;

		after.current = undefined;

		if (!editing && next === 'goOn') {
			_goOnFrom(fieldRef.current, onGoOn);
		} else if (!editing && next === 'focus') {
			bodyRef.current?.focus();
		}
		// Only when the comment opens or closes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [editing]);

	const rest = <div className="markdown-text"><CommentMarkdown text={text} /></div>;

	if (!editor || !state) {
		return <div className={`${className} comment-field is-rendered`}><div className="comment-body">{rest}</div></div>;
	}

	const close = (): void => {
		open.current = false;
		editor.leave();
		setCaret(undefined);
		onLeave?.();
	};

	const finish = (how: MarkdownEditorFinish): void => {
		if (how === 'cancel') {
			editor.revert();
		}

		after.current = how === 'goOn' ? 'goOn' : 'focus';
		close();
	};

	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		if (!editing) {
			// A link in the comment is followed with the text open, not at rest.
			event.preventDefault();
			setCaret({ x: event.clientX, y: event.clientY });
		}
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (!editing && event.target === event.currentTarget && event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
			event.preventDefault();
			event.stopPropagation();
			setCaret('end');
		}
	};

	/**
	 * An action of the menu that writes the text being edited before it acts.
	 * @param action The action.
	 * @returns The action, or `undefined` where the comment cannot take it.
	 */
	const afterWriting = (action: (() => void) | undefined): (() => void) | undefined => action && ((): void => {
		if (open.current) {
			close();
		}

		action();
	});

	// Leaving the comment writes its text; the focus going to the comment itself, as a key closing it sends it, or to its menu, does not.
	const handleBlur = (event: FocusEvent<HTMLDivElement>): void => {
		const next = event.relatedTarget;

		if (open.current && !(next instanceof Node && event.currentTarget.contains(next))) {
			close();
		}
	};

	const rejection = state.rejection && <RowError message={getEditProblemMessage(state.rejection)} onDismiss={() => editor.dismissRejection()} />;

	return (
		<div ref={fieldRef} className={`${className} comment-field ${editing ? 'is-editing' : 'is-rendered'}${grip ? ' has-grip' : ''}`} onContextMenu={editing ? undefined : menu.openOnContextMenu} onBlur={handleBlur}>
			{grip && !editing && <span className="comment-grip"><RowGrip label="comment" onMoveUp={onMoveUp} onMoveDown={onMoveDown} {...grip} /></span>}
			<div ref={bodyRef} className="comment-body" role="group" tabIndex={0} aria-label={label} onClick={handleClick} onKeyDown={handleKeyDown}>
				{editing
					? <MarkdownEditor text={text} label={getCommentEditingLabel(label)} placeholder={PLACEHOLDER} caret={caret} className="markdown-text" fallback={rest} onChange={markdown => editor.input(_trimEnd(markdown))} onFinish={finish} />
					: rest}
			</div>
			<CommentMenu control={menu} actions={{ onEdit: editing ? undefined : () => setCaret('end'), onMoveUp: afterWriting(onMoveUp), onMoveDown: afterWriting(onMoveDown), onRemove: removeComment }} />
			{removable && <RowRemoveButton label="Remove comment" title="Remove comment" onRemove={removeComment} />}
			{rejection}
		</div>
	);
}

/**
 * The Markdown text of a comment without the line breaks the editor ends it with, which would
 * write empty comment lines.
 * @param markdown The text.
 * @returns The text.
 */
function _trimEnd(markdown: string): string {
	return markdown.replace(/\s+$/, '');
}

/**
 * What a comment acts on a command with.
 */
interface CommentCommandContext {
	/**
	 * The ⋮ menu of the comment.
	 */
	menu: ReturnType<typeof useMenu>;

	/**
	 * Removes the comment.
	 */
	removeComment: () => void;

	/**
	 * Moves the comment up, where it can move.
	 */
	onMoveUp?: () => void;

	/**
	 * Moves the comment down, where it can move.
	 */
	onMoveDown?: () => void;
}

/**
 * Act on a command of the form editor run in a comment: Remove removes the comment and the moves
 * move it, which a comment that cannot move keeps from its row or card; Open menu opens its menu.
 * @param command The command.
 * @param context What the comment acts with.
 * @returns Whether the comment acted on the command.
 */
function _runCommentCommand(command: FormEditorCommand, context: CommentCommandContext): boolean {
	switch (command) {
		case 'remove':
			context.removeComment();
			return true;
		case 'moveUp':
			context.onMoveUp?.();
			return true;
		case 'moveDown':
			context.onMoveDown?.();
			return true;
		case 'openMenu':
			context.menu.openAtButton();
			return true;
		default:
			return false;
	}
}

/**
 * Move the focus on from a comment: into the values of the row it stands above or in, else to the
 * Add property row of the card it ends, else where the caller sends it.
 * @param field The element of the comment.
 * @param onGoOn Moves the focus on from a comment of its own.
 */
function _goOnFrom(field: HTMLElement | null, onGoOn: (() => void) | undefined): void {
	const row = field?.closest<HTMLElement>('.statement-line');
	const list = field?.closest<HTMLElement>('.statement-list');

	if (row) {
		focusRowField(row, 'value');
	} else if (list) {
		getAddPropertyFieldOf(list)?.focus();
	} else {
		onGoOn?.();
	}
}
