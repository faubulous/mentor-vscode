import { ClipboardEvent, KeyboardEvent, MouseEvent, useEffect, useId, useRef, useState } from 'react';
import type { ManchesterProblem } from '@faubulous/mentor-rdf-parsers';
import { ClassExpressionKind, ManchesterExpressionData, ManchesterTokenData } from '../form-editor-model';
import { ClassExpressionAnswer, useClassExpressionRead } from '../hooks/use-class-expression-read';
import { useManchesterCompletion } from '../hooks/use-manchester-completion';
import { useManchesterContent } from '../hooks/use-manchester-content';
import { ManchesterCompletionItem } from '../state/manchester-completion-items';
import { getManchesterPieces, shiftTokens } from '../state/manchester-expressions';
import { RowValue } from '../state/row-value';
import { EditedRow } from './edited-row';
import { EditableSelection, getEditableSelection, getEditableText, getPillOf, getPillRange } from './manchester-editable';
import { ManchesterCompletionList } from './manchester-completion-list';
import { RowError } from './row-error';

/**
 * Properties of the {@link ManchesterInput} component.
 */
export interface ManchesterInputProps {
	/**
	 * The expression as the document writes it, or as it was read when it was written last.
	 */
	written: ManchesterExpressionData;

	/**
	 * Whether the row takes class expressions or data ranges.
	 */
	kind: ClassExpressionKind;

	/**
	 * The value the expression is.
	 */
	value: RowValue;

	/**
	 * The index of the value among the values of the row.
	 */
	index: number;

	/**
	 * The anchor of the value, where the document writes it.
	 */
	anchor?: number;

	/**
	 * Whether the input takes the focus once it is shown, as that of a new expression does.
	 */
	autoFocus?: boolean;

	/**
	 * The row.
	 */
	edited: EditedRow;
}

/**
 * The text typed into the input, and whether it was written.
 */
interface TypedText {
	/**
	 * The text.
	 */
	text: string;

	/**
	 * Whether the text was written, so the input shows what the document writes once it changes.
	 */
	committed: boolean;
}

/**
 * The class expression or data range of a blank node of an edited row, typed in the Manchester
 * syntax, with the names of resources as their pills, as the box of resources shows them: a name
 * turns into its pill once the caret leaves it, the caret steps over a pill, Backspace removes it
 * whole and a double click turns it back into its name to edit. Keywords and literals are
 * highlighted as the host reads the text while it is typed, its problems are underlined, and the
 * keywords and names that may be written at the caret are offered under it, as Ctrl+Space asks for
 * at any time. Enter and
 * leaving the input write the text in place of the value where it reads without problems, else its
 * problem is shown and the text stays; an emptied text removes the value. Shift+Enter starts a new
 * line and Escape gives up the text.
 * @param props The expression, its value and the row.
 * @returns The input.
 */
export function ManchesterInput({ written, kind, value, index, anchor, autoFocus = false, edited }: ManchesterInputProps): React.JSX.Element {
	const { editor, state } = edited;
	const predicate = state.draft.predicate;
	const reading = useClassExpressionRead(predicate ? { subject: editor.subject, predicate, kind, anchor } : undefined);
	const [typed, setTyped] = useState<TypedText>();
	const [caret, setCaret] = useState(0);
	// Where the name being typed stands, which stays text until the caret leaves it.
	const [typing, setTyping] = useState<number>();
	const [failed, setFailed] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const textRef = useRef(written.text);
	// The selection as typing and moving the caret tell it, before the input renders again.
	const selectionRef = useRef<EditableSelection>({ anchor: 0, focus: 0 });
	const listId = useId();
	const text = typed?.text ?? written.text;
	const answer = reading.answer?.text === text ? reading.answer : undefined;
	const tokens = _tokensOf(text, typed, written, answer, reading.answer);
	const completions = useManchesterCompletion(text, caret, answer, predicate ? { subject: editor.subject, predicate } : undefined);
	const { items, active } = completions;
	const shown = items.length > 0;
	const problems = answer ? _shownProblems(answer.read.problems, caret, failed) : [];

	textRef.current = text;
	useManchesterContent(rootRef, text, getManchesterPieces(text, tokens, problems, typing), selectionRef);

	// The input of a new expression takes the focus once it is shown.
	useEffect(() => {
		if (autoFocus) {
			rootRef.current?.focus();
		}
	}, [autoFocus]);

	// What the document writes replaces the text once the text was written and the document changed.
	useEffect(() => {
		setTyped(current => current?.committed ? undefined : current);
	}, [written.text]);

	// The caret moved without typing, as by the arrows or the pointer, closes the list of completions
	// and ends the name being typed once it leaves it.
	useEffect(() => {
		const follow = (): void => {
			const root = rootRef.current;
			const selection = root && root.ownerDocument.activeElement === root ? getEditableSelection(root) : undefined;

			if (selection && selection.focus !== selectionRef.current.focus) {
				selectionRef.current = selection;
				setCaret(selection.focus);
				completions.setOpen(false);
				setTyping(current => _stillTyping(tokens, current, selection.focus));
			} else if (selection) {
				selectionRef.current = selection;
			}
		};

		document.addEventListener('selectionchange', follow);

		return () => document.removeEventListener('selectionchange', follow);
	});

	const type = (next: string, at: number, list: boolean, name?: number): void => {
		selectionRef.current = { anchor: at, focus: at };
		setTyped({ text: next, committed: false });
		setCaret(at);
		setTyping(name);
		completions.setOpen(list);
		setFailed(false);
		reading.request(next, at, !list);
	};

	const insert = (inserted: string): void => {
		const { anchor, focus } = selectionRef.current;
		const start = Math.min(anchor, focus);

		type(text.slice(0, start) + inserted + text.slice(Math.max(anchor, focus)), start + inserted.length, false);
	};

	const pick = (item: ManchesterCompletionItem): void => {
		const picked = completions.written(item);

		if (picked) {
			type(picked.text, picked.caret, false);
		}
	};

	const handleInput = (): void => {
		const root = rootRef.current;
		const selection = root ? getEditableSelection(root) : undefined;

		if (root && selection) {
			type(getEditableText(root), selection.focus, true, selection.focus);
		}
	};

	const commit = async (): Promise<void> => {
		if (!typed || typed.committed) {
			return;
		}

		const committed = typed.text;

		if (committed === written.text) {
			setTyped(undefined);
			reading.reset();

			return;
		}

		const read = committed.trim() === '' ? { values: [], expressions: [] } : await reading.settle(committed);

		if (textRef.current !== committed || !read) {
			return;
		}

		if (!read.values) {
			setFailed(true);

			return;
		}

		setTyped({ text: committed, committed: true });
		editor.replaceExpression(value, index, read.values, read.expressions ?? []);
	};

	const revert = (): void => {
		setTyped(undefined);
		setTyping(undefined);
		completions.setOpen(false);
		setFailed(false);
		reading.reset();
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.nativeEvent.isComposing) {
			return;
		}

		if (shown && _handleListKey(event, items, active, completions.setActive, pick, () => completions.setOpen(false))) {
			return;
		}

		if (event.key === ' ' && event.ctrlKey) {
			const at = selectionRef.current.focus;

			event.preventDefault();
			setCaret(at);
			completions.setOpen(true);
			reading.request(text, at, true);
		} else if (event.key === 'Enter' && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
			event.preventDefault();
			insert('\n');
		} else if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey) {
			// Enter writes the text; the row confirms it as it does any other value.
			event.preventDefault();
			void commit();
		} else if (event.key === 'Escape') {
			revert();
		}
	};

	// A double click on a pill turns it into its name, the caret after it.
	const handleDoubleClick = (event: MouseEvent<HTMLDivElement>): void => {
		const pill = getPillOf(event.target);

		if (pill && rootRef.current) {
			const { end } = getPillRange(rootRef.current, pill);

			selectionRef.current = { anchor: end, focus: end };
			setCaret(end);
			setTyping(end);
		}
	};

	return (
		<>
			<div
				ref={rootRef}
				className="manchester-box input-field manchester-input"
				contentEditable={predicate ? 'plaintext-only' : false}
				role="textbox"
				tabIndex={0}
				aria-multiline="true"
				aria-label="Class expression"
				aria-readonly={!predicate}
				aria-autocomplete="list"
				aria-expanded={shown}
				aria-controls={shown ? listId : undefined}
				aria-activedescendant={shown ? `${listId}-${active}` : undefined}
				data-placeholder={predicate ? 'Type a class expression' : 'Pick a property first'}
				spellCheck={false}
				onInput={event => !(event.nativeEvent as InputEvent).isComposing && handleInput()}
				onCompositionEnd={handleInput}
				onKeyDown={handleKeyDown}
				onPaste={(event: ClipboardEvent<HTMLDivElement>) => { event.preventDefault(); insert(event.clipboardData.getData('text/plain')); }}
				onDrop={event => event.preventDefault()}
				onDoubleClick={handleDoubleClick}
				onBlur={() => { completions.setOpen(false); setTyping(undefined); void commit(); }}
			/>
			{shown && <ManchesterCompletionList id={listId} items={items} active={active} onActivate={completions.setActive} onPick={pick} />}
			{failed && problems.length > 0 && <RowError message={problems[0].message} onDismiss={() => setFailed(false)} />}
		</>
	);
}

/**
 * The name still being typed once the caret moved: it ends once the caret leaves the name, which
 * is the token at where it was typed, or where no token is known there yet, once the caret moves.
 * @param tokens The tokens of the text.
 * @param typing Where the name being typed stands, if one is.
 * @param caret Where the caret stands now.
 * @returns Where the name still being typed stands, or `undefined` for none.
 */
function _stillTyping(tokens: readonly ManchesterTokenData[], typing: number | undefined, caret: number): number | undefined {
	if (typing === undefined) {
		return undefined;
	}

	const token = tokens.find(candidate => candidate.range.start <= typing && typing <= candidate.range.end && candidate.kind === 'entity');

	if (token) {
		return token.range.start <= caret && caret <= token.range.end ? typing : undefined;
	}

	return caret === typing ? typing : undefined;
}

/**
 * The tokens the text is highlighted by: those the host read for it, else those of the text it
 * was read as or written as last, carried over to it, so the highlighting follows the typing
 * while the host reads it.
 * @param text The text.
 * @param typed The text typed, where it was typed.
 * @param written The expressions the document writes.
 * @param answer The answer for the text, where there is one.
 * @param last The last answer, for whatever text it was.
 * @returns The tokens.
 */
function _tokensOf(text: string, typed: TypedText | undefined, written: ManchesterExpressionData, answer: ClassExpressionAnswer | undefined, last: ClassExpressionAnswer | undefined): ManchesterExpressionData['tokens'] {
	if (answer) {
		return answer.read.tokens;
	}

	if (!typed) {
		return written.tokens;
	}

	return last ? shiftTokens(last.text, text, last.read.tokens) : shiftTokens(written.text, text, written.tokens);
}

/**
 * The problems that are underlined: all of them once writing the text failed, else those away
 * from the caret, as the expression typed there is not done yet.
 * @param problems The problems of the text.
 * @param caret Where the caret stands.
 * @param failed Whether writing the text failed.
 * @returns The problems.
 */
function _shownProblems(problems: readonly ManchesterProblem[], caret: number, failed: boolean): ManchesterProblem[] {
	return failed ? [...problems] : problems.filter(problem => caret < problem.range.start || caret > problem.range.end);
}

/**
 * Handle a key the open list of completions takes: the arrows move among the items, Enter and Tab
 * pick the item the arrows stand on and Escape closes the list.
 * @param event The key event.
 * @param items The items.
 * @param active The index of the item the arrows stand on.
 * @param setActive Moves the arrows to an item.
 * @param pick Picks an item.
 * @param close Closes the list.
 * @returns Whether the list took the key.
 */
function _handleListKey(event: KeyboardEvent<HTMLElement>, items: readonly ManchesterCompletionItem[], active: number, setActive: (index: number) => void, pick: (item: ManchesterCompletionItem) => void, close: () => void): boolean {
	if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
		return false;
	}

	switch (event.key) {
		case 'ArrowDown':
			setActive((active + 1) % items.length);
			break;
		case 'ArrowUp':
			setActive((active - 1 + items.length) % items.length);
			break;
		case 'Enter':
		case 'Tab':
			pick(items[active] ?? items[0]);
			break;
		case 'Escape':
			close();
			break;
		default:
			return false;
	}

	event.preventDefault();
	event.stopPropagation();

	return true;
}
