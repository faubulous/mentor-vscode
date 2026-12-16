import { ClipboardEvent, FocusEvent, KeyboardEvent, MouseEvent, RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { NamedNode } from '@rdfjs/types';
import type { ManchesterProblem } from '@faubulous/mentor-rdf-parsers';
import { ClassExpressionKind, ManchesterExpressionData, ManchesterTokenData, NamespaceData, TermData, TermSearchTargetType } from '../form-editor-model';
import { EditedRow } from '../components/edited-row';
import { isShownUnquoted } from '@src/services/vocabulary/manchester-label-quoting';
import { getPrefixedNameIn } from '../components/datatype-labels';
import { ValueTextSelection, getValueTextOf, getValueTextSelection, keepCaretBeforeInferred, markCurrentLine, renderValueText, setValueTextSelection } from '../components/value-text-editable';
import { handleCompletionListKey } from '../components/manchester-completion-list';
import { useFormEditorContext } from '../state/form-editor-context';
import { useResourceCardDraft } from '../state/resource-card-draft-context';
import { shiftTokens } from '../state/manchester-expressions';
import { getDefaultAnnotation, startsLiteral } from '../state/new-value-type';
import { RowValue } from '../state/row-value';
import { ValueTextContent, getAppliedValueTextCaret, getBoundNames, getInferredTextContent, getValueTextContent, getValueTextSignature, getValueTextValueAt, isQuotedValueTextAt, isValueTextSeparatorAt, joinValueText, layOutValueText, splitValueText } from '../state/value-text';
import { LiteralAnnotation } from '../state/literal-annotation';
import { PrefixProposal } from '../state/prefix-proposal';
import { runFormEditorCommand, useFormEditorCommand } from './use-form-editor-command';
import { useClassExpressionRead } from './use-class-expression-read';
import { isDefinitionModifierHeld } from './use-definition-modifier';
import { ManchesterCompletionState, useManchesterCompletion } from './use-manchester-completion';

/**
 * A value of a row that the text of its values shows.
 */
export interface ValueTextEntry {
	/**
	 * The value.
	 */
	value: RowValue;

	/**
	 * The view of the value.
	 */
	view: TermData;

	/**
	 * The index of the value among the values of the row.
	 */
	index: number;
}

/**
 * The text of the values as it is typed, apart from the text the values write.
 */
interface TypedValueText {
	/**
	 * The text.
	 */
	text: string;

	/**
	 * The tokens that colour it, as they were read last.
	 */
	tokens: ManchesterTokenData[];

	/**
	 * The problems that applying it found, underlined.
	 */
	problems: ManchesterProblem[];

	/**
	 * Whether the text was applied, so the text the values write replaces it once they change.
	 */
	committed: boolean;
}

/**
 * What typing where a value is to start starts instead of text.
 */
export interface ValueStarts {
	/**
	 * Starts a new blank node after the values, as `[` does.
	 */
	onStartNode?: () => void;

	/**
	 * Starts a new literal, which takes the focus, as `"` does with no text, and turning a value
	 * into a literal does with its text and the annotation picked for it.
	 */
	onStartText?: (text?: string, annotation?: LiteralAnnotation, missingPrefix?: PrefixProposal) => void;
}

/**
 * The editor of the text of the values of a row, as its element is driven.
 */
export interface ValueTextEditing {
	/**
	 * Holds the element of the editor.
	 */
	rootRef: RefObject<HTMLDivElement | null>;

	/**
	 * Whether the editor holds no text.
	 */
	empty: boolean;

	/**
	 * Whether each value stands on a line of its own.
	 */
	rows: boolean;

	/**
	 * Whether the values the reasoner infers follow the text on its line, which they do while both
	 * stand on one line; they stand on a line of their own otherwise.
	 */
	inferredFollow: boolean;

	/**
	 * Whether the editor takes no typing, as before the predicate of a new row is picked.
	 */
	readOnly: boolean;

	/**
	 * The completion offered at the caret.
	 */
	completions: ManchesterCompletionState;

	/**
	 * Pick a completion.
	 */
	pick: (item: Parameters<ManchesterCompletionState['written']>[0]) => void;

	/**
	 * Whether a value of the text can be turned into a literal, as the rows of the types of a
	 * resource and rows still without a predicate cannot.
	 */
	turnsIntoLiteral: boolean;

	/**
	 * Turn the value at the caret into a literal of its text with an annotation, which takes the
	 * focus, the rest of the text applied.
	 * @param annotation The language or datatype of the literal.
	 * @param missingPrefix The prefix to declare for the datatype, where the document declares none.
	 */
	turnIntoLiteral: (annotation: LiteralAnnotation, missingPrefix?: PrefixProposal) => Promise<void>;

	/**
	 * Give the editor the focus back with the caret where it stood, as after the annotation picker.
	 */
	focusAtCaret: () => void;

	/**
	 * The handlers of the events of the element.
	 */
	handlers: {
		onInput: () => void;
		onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
		onFocus: () => void;
		onBlur: (event: FocusEvent<HTMLDivElement>) => void;
		onMouseDown: (event: MouseEvent<HTMLDivElement>) => void;
		onPaste: (event: ClipboardEvent<HTMLDivElement>) => void;
	};
}

/**
 * Drive the editor of the text of the values of a row: the values in the Manchester syntax,
 * separated by commas, on one line or in rows. A click places the caret and what is shown is what
 * is edited. Typing changes no colour, problem or layout; Enter applies the text in place, the
 * caret kept in its value, and Ctrl+Enter, Tab and leaving the editor apply it and move on; the text
 * is split into its values and read, the layout decided again. Escape reverts the text to what it
 * was when it took the focus or was applied last, and with nothing to revert leaves the editor for
 * the row. A text with problems is kept with them underlined and
 * nothing is written; an emptied text removes the values. In rows, a comma typed at the end of a
 * line opens a new line; `[` typed where a value is to start starts a blank node and `"` a
 * literal, where the row takes them. The name under the pointer goes to its definition by a click with the
 * modifier of Go to Definition, and that under the caret by F12.
 * @param entries The values the text shows, in order.
 * @param kind Whether the row takes class expressions or data ranges; none for names only.
 * @param edited The row.
 * @param namesOf The type of terms offered where the row takes names only.
 * @param starts What `[` and `"` typed where a value is to start start, where the row takes them.
 * @param inferred The values the reasoner infers for the row, which follow the text and cannot be edited.
 * @returns The editing.
 */
export function useValueTextEditor(entries: readonly ValueTextEntry[], kind: ClassExpressionKind | undefined, edited: EditedRow, namesOf: TermSearchTargetType | undefined, starts: ValueStarts = {}, inferred: readonly ManchesterExpressionData[] = []): ValueTextEditing {
	const { editor, state } = edited;
	const { namespaces, definitionModifier, onGoToDefinition } = useFormEditorContext();
	const draft = useResourceCardDraft();
	const predicate = state.draft.predicate;
	const anchors = entries.flatMap(entry => entry.value.kind === 'written' && entry.view.anchor !== undefined ? [entry.view.anchor] : []);
	const written = getValueTextContent(entries.map(entry => getValueTextExpression(entry, namespaces)));
	const insertedRef = useRef<Record<string, string>>({});
	const names = getBoundNames(written, insertedRef.current);
	const reading = useClassExpressionRead(predicate ? { subject: editor.subject, predicate, kind, anchors, names } : undefined);
	const [typed, setTypedState] = useState<TypedValueText>();
	const [caret, setCaret] = useState(0);
	const rootRef = useRef<HTMLDivElement>(null);
	const selectionRef = useRef<ValueTextSelection>({ anchor: 0, focus: 0 });
	const typedRef = useRef(typed);
	const entriesRef = useRef(entries);
	const snapshotRef = useRef<TypedValueText | undefined>(undefined);
	const revertingRef = useRef(false);
	const writeRequestedRef = useRef(false);
	const shown = typed ?? { ...written, problems: [], committed: true };
	const rows = typed ? typed.text.includes('\n') : written.rows;
	const completions = useManchesterCompletion(shown.text, caret, reading.answer, predicate ? { subject: editor.subject, predicate } : undefined, kind ? undefined : namesOf);

	entriesRef.current = entries;

	const setTyped = (next: TypedValueText | undefined): void => {
		typedRef.current = next;
		setTypedState(next);
	};

	const following = getInferredTextContent({ ...shown, rows }, inferred);

	useRenderedText(rootRef, shown, selectionRef, following);

	// The text the values write replaces an applied text once they change, as the document wrote them.
	useEffect(() => {
		insertedRef.current = {};

		if (typedRef.current?.committed) {
			setTyped(undefined);
		}
	}, [written.text]);

	useCurrentLine(rootRef, selectionRef, completions, setCaret);

	/**
	 * Take a text as it is typed, its tokens and problems moved with it but read anew only once it
	 * is applied; a name it was given by a completion is coloured at once, as its resource is known.
	 * @param text The text.
	 * @param at Where the caret stands in it.
	 * @param named The token of a name inserted by a completion.
	 */
	const type = (text: string, at: number, named?: ManchesterTokenData): void => {
		const before = typedRef.current ?? { ...written, problems: [], committed: true };
		const outside = <T extends { range: { start: number; end: number } }>(items: T[]): T[] => named ? items.filter(item => item.range.end <= named.range.start || item.range.start >= named.range.end) : items;
		const tokens = [...outside(shiftTokens(before.text, text, before.tokens)), ...(named ? [named] : [])].sort((first, second) => first.range.start - second.range.start);

		selectionRef.current = { anchor: at, focus: at };
		setTyped({ text, tokens, problems: outside(shiftTokens(before.text, text, before.problems)), committed: false });
		setCaret(at);
		completions.setOpen(true);
		reading.request(text, at);
	};

	const insert = (inserted: string): void => {
		const { anchor, focus } = selectionRef.current;
		const start = Math.min(anchor, focus);

		type(shown.text.slice(0, start) + inserted + shown.text.slice(Math.max(anchor, focus)), start + inserted.length);
	};

	/**
	 * Apply the text: split it into its values, read them and write them, the caret kept in its
	 * value. A text with problems is kept with them, and writes nothing.
	 * @returns Whether the text is applied, as one with nothing to apply is.
	 */
	const apply = async (): Promise<boolean> => {
		const current = typedRef.current;

		if (!current || current.committed) {
			return true;
		}

		const values = splitValueText(current.text);
		const targets = entriesRef.current.map(entry => entry.value);
		const caret = getAppliedValueTextCaret(current.text, selectionRef.current.focus);

		if (joinValueText(values) === joinValueText(splitValueText(written.text))) {
			selectionRef.current = { anchor: caret, focus: caret };
			setTyped(undefined);
			reading.reset();

			return true;
		}

		if (values.length === 0) {
			selectionRef.current = { anchor: 0, focus: 0 };
			setTyped({ text: '', tokens: [], problems: [], committed: true });
			editor.replaceTextValues(targets, [], []);

			return true;
		}

		const read = await reading.settle(joinValueText(values));

		if (!read || typedRef.current?.text !== current.text) {
			return false;
		}

		const layout = layOutValueText(values, read.tokens);

		selectionRef.current = { anchor: caret, focus: caret };
		setTyped({ text: layout.text, tokens: layout.tokens, problems: read.values ? [] : read.problems, committed: read.values !== undefined });

		if (read.values) {
			editor.replaceTextValues(targets, read.values, read.expressions ?? []);
		}

		return read.values !== undefined;
	};

	/**
	 * Write the values of the text as it is typed, as a picked name or a comma that ends a value
	 * does: the text stays as it is, with the caret where it is, and is laid out only once it is
	 * applied. A text with problems writes nothing and shows them only once it is applied.
	 */
	const writeTyped = async (): Promise<void> => {
		const current = typedRef.current;

		if (!current || current.committed) {
			return;
		}

		const values = splitValueText(current.text);

		if (values.length === 0 || joinValueText(values) === joinValueText(splitValueText(written.text))) {
			return;
		}

		const targets = entriesRef.current.map(entry => entry.value);
		const read = await reading.settle(joinValueText(values));

		// Writing reads the text at once, in place of the read the completion of the text waits for.
		if (typedRef.current?.text === current.text) {
			reading.request(current.text, selectionRef.current.focus, true);
		}

		if (read?.values) {
			editor.replaceTextValues(targets, read.values, read.expressions ?? []);
		}
	};

	// The text typed is written once it is drawn, when the read knows the names it was given.
	useEffect(() => {
		if (writeRequestedRef.current) {
			writeRequestedRef.current = false;
			void writeTyped();
		}
	});

	/**
	 * Apply the text and keep the focus, so that Escape afterwards reverts to what was applied.
	 */
	const applyInPlace = async (): Promise<void> => {
		if (await apply()) {
			snapshotRef.current = typedRef.current;
		}
	};

	/**
	 * Revert the text to what it was when the editor took the focus or the text was applied last.
	 * @returns Whether there was anything to revert.
	 */
	const revert = (): boolean => {
		const snapshot = snapshotRef.current;

		completions.setOpen(false);

		if (shown.text === (snapshot ?? written).text) {
			return false;
		}

		const length = (snapshot ?? written).text.length;

		insertedRef.current = {};
		selectionRef.current = { anchor: Math.min(selectionRef.current.anchor, length), focus: Math.min(selectionRef.current.focus, length) };
		setTyped(snapshot);
		reading.reset();

		return true;
	};

	/**
	 * Leave the editor for its row, writing nothing on the way.
	 */
	const leave = (): void => {
		revertingRef.current = true;
		rootRef.current?.closest<HTMLElement>('.statement-line')?.focus();
	};

	const turnIntoLiteral = async (annotation: LiteralAnnotation, missingPrefix?: PrefixProposal): Promise<void> => {
		const before = typedRef.current ?? { ...written, problems: [], committed: true };
		const value = getValueTextValueAt(before.text, selectionRef.current.focus);

		if (!value || !starts.onStartText) {
			return;
		}

		const text = before.text.slice(0, value.start) + before.text.slice(value.end);

		selectionRef.current = { anchor: value.start, focus: value.start };
		setTyped({ text, tokens: shiftTokens(before.text, text, before.tokens), problems: shiftTokens(before.text, text, before.problems), committed: false });
		await apply();
		starts.onStartText(_literalTextOf(value.text), annotation, missingPrefix);
	};

	const focusAtCaret = (): void => {
		const root = rootRef.current;
		const caret = selectionRef.current;

		if (root) {
			root.focus();
			setValueTextSelection(root, caret);
			markCurrentLine(root, caret.focus);
		}
	};

	// The key that adds a property elsewhere applies the text and goes on to the values of the next row, as Ctrl+↓ does.
	useFormEditorCommand(rootRef, (command, target) => {
		if (command !== 'insertBelow' || target !== rootRef.current) {
			return false;
		}

		void apply().then(applied => {
			if (applied && rootRef.current) {
				runFormEditorCommand('focusNextRow', rootRef.current);
			}
		});

		return true;
	});

	const handleInput = (): void => {
		const root = rootRef.current;
		const selection = root ? getValueTextSelection(root) : undefined;

		if (!root || !selection) {
			return;
		}

		const text = getValueTextOf(root);

		// Text that starts a literal where the row takes literals goes into a literal of its own, and leaves the text empty.
		if (shown.text === '' && entries.length === 0 && startsLiteral(text, edited.defaultType)) {
			renderValueText(root, '', [], []);
			setTyped(undefined);
			edited.focusValue(editor.startLiteral(text, getDefaultAnnotation(edited.defaultType)), selection.focus);

			return;
		}

		type(text, selection.focus);

		if (_typedSeparator(shown.text, text, selection.focus)) {
			writeRequestedRef.current = true;
		}
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.nativeEvent.isComposing) {
			return;
		}

		// A key acts before the inferred values after the text, even right after End put the caret after them.
		if (rootRef.current) {
			keepCaretBeforeInferred(rootRef.current);
		}

		if (completions.items.length > 0 && handleCompletionListKey(event, completions.items, completions.active, completions.setActive, pick, () => completions.setOpen(false))) {
			return;
		}

		// `[` starts a blank node, which stands after the text as its nested card, where it is no text of a name or a facet; `"` typed where a value is to start starts a literal.
		const at = selectionRef.current.focus;
		const opensNode = event.key === '[' && _opensNode(shown.text, at, kind);
		const start = opensNode ? starts.onStartNode : event.key === '"' && _isAtEmptyValue(shown.text, at) ? starts.onStartText : undefined;

		if (start) {
			event.preventDefault();
			start();

			return;
		}

		_handleEditorKey(event, { shown, rows, selection: selectionRef.current, applyInPlace, revert, leave, insert, openCompletions, goToDefinition: onGoToDefinition });
	};

	const openCompletions = (): void => {
		const at = selectionRef.current.focus;

		setCaret(at);
		completions.setOpen(true);
		reading.request(shown.text, at, true);
	};

	const pick = (item: Parameters<ManchesterCompletionState['written']>[0]): void => {
		// A label that stands for another resource in the text already is inserted by the name that names only this one.
		const taken = item.iri !== undefined && names[item.insert] !== undefined && names[item.insert] !== item.iri;
		const inserted = taken && item.uniqueInsert ? { ...item, insert: item.uniqueInsert } : item;
		const picked = completions.written(inserted);

		if (picked) {
			if (inserted.iri) {
				insertedRef.current = { ...insertedRef.current, [inserted.insert]: inserted.iri };
			}

			type(picked.text, picked.caret, inserted.iri ? { kind: 'entity', range: picked.range, iri: inserted.iri } : undefined);
			completions.setOpen(false);

			if (inserted.iri) {
				writeRequestedRef.current = true;
			}
		}
	};

	return {
		rootRef,
		empty: shown.text === '',
		rows,
		inferredFollow: following !== undefined,
		readOnly: !predicate,
		completions,
		pick,
		turnsIntoLiteral: starts.onStartText !== undefined && predicate !== undefined,
		turnIntoLiteral,
		focusAtCaret,
		handlers: {
			onInput: handleInput,
			onKeyDown: handleKeyDown,
			onFocus: () => {
				const root = rootRef.current;

				snapshotRef.current = typedRef.current;

				// The focus may come back with the caret where it stood, as from another part of VS Code,
				// which moves no selection that would frame the line of the caret again.
				if (root) {
					markCurrentLine(root, (getValueTextSelection(root) ?? selectionRef.current).focus);
				}
			},
			onBlur: event => {
				const root = rootRef.current;

				completions.setOpen(false);

				if (revertingRef.current) {
					revertingRef.current = false;
				} else {
					const applying = apply();

					draft?.holdWhile?.(applying);
				}

				// The line keeps its mark while the focus is beside the editor, as in the annotation picker, which the mark anchors.
				if (root && !(event.relatedTarget instanceof Node && root.parentElement?.contains(event.relatedTarget))) {
					markCurrentLine(root, undefined);
				}
			},
			onMouseDown: event => handleDefinitionMouseDown(event, definitionModifier, onGoToDefinition),
			onPaste: event => {
				event.preventDefault();
				insert(event.clipboardData.getData('text/plain'));
			}
		}
	};
}

/**
 * Go to the definition of the name a click with the modifier of Go to Definition landed on, without
 * placing the caret or giving the focus.
 * @param event The press of the pointer.
 * @param modifier The modifier.
 * @param goToDefinition Goes to the definition of a resource.
 * @returns Whether the press went to a definition.
 */
export function handleDefinitionMouseDown(event: MouseEvent<HTMLElement>, modifier: Parameters<typeof isDefinitionModifierHeld>[1], goToDefinition: ((iri: string) => void) | undefined): boolean {
	const name = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-iri]') : null;

	if (!name?.dataset.iri || !goToDefinition || event.button !== 0 || !isDefinitionModifierHeld(event, modifier)) {
		return false;
	}

	event.preventDefault();
	event.stopPropagation();
	goToDefinition(name.dataset.iri);

	return true;
}

/**
 * What the keys of the editor act with.
 */
interface EditorKeyContext {
	shown: TypedValueText;
	rows: boolean;
	selection: ValueTextSelection;
	applyInPlace: () => Promise<void>;
	revert: () => boolean;
	leave: () => void;
	insert: (text: string) => void;
	openCompletions: () => void;
	goToDefinition: ((iri: string) => void) | undefined;
}

/**
 * Handle a key of the editor: Enter applies the text and keeps the focus, Escape reverts it and
 * with nothing to revert leaves for the row, Shift+Enter breaks no line, Enter with a modifier goes
 * on up to the form as its command, a comma at the end of a line in rows opens a new line,
 * Ctrl+Space asks for completions and F12 goes to the definition of the name at the caret.
 * @param event The key event.
 * @param context What the keys act with.
 */
function _handleEditorKey(event: KeyboardEvent<HTMLDivElement>, context: EditorKeyContext): void {
	const { shown, rows, selection, applyInPlace, revert, leave, insert, openCompletions, goToDefinition } = context;
	const plain = !event.ctrlKey && !event.metaKey && !event.altKey;

	if (event.key === 'Enter' && plain) {
		event.preventDefault();
		event.stopPropagation();

		if (!event.shiftKey) {
			void applyInPlace();
		}
	} else if (event.key === 'Enter') {
		// The command reaches the form by the key, which goes on up to the webview.
		event.preventDefault();
	} else if (event.key === 'Escape') {
		event.preventDefault();

		// With nothing to revert, the row gives up what else was typed into it, as Escape in any of its fields does.
		if (revert()) {
			event.stopPropagation();
		} else {
			leave();
		}
	} else if (event.key === ',' && plain && rows && selection.anchor === selection.focus && _atLineEnd(shown.text, selection.focus)) {
		event.preventDefault();
		insert(',\n');
	} else if (event.key === ' ' && event.ctrlKey) {
		event.preventDefault();
		openCompletions();
	} else if (event.key === 'F12' && plain && !event.shiftKey) {
		const iri = shown.tokens.find(token => token.iri && token.range.start <= selection.focus && selection.focus <= token.range.end)?.iri;

		if (iri && goToDefinition) {
			event.preventDefault();
			goToDefinition(iri);
		}
	}
}

/**
 * Whether `[` typed at an offset of a text starts a blank node: anywhere but in a quoted name, a
 * string or an IRI, and in a text of expressions but right after a name, where it starts the
 * facets of a datatype.
 * @param text The text.
 * @param offset The offset.
 * @param kind Whether the text holds class expressions or data ranges; none for names only.
 * @returns `true` where `[` starts a blank node.
 */
function _opensNode(text: string, offset: number, kind: ClassExpressionKind | undefined): boolean {
	if (isQuotedValueTextAt(text, offset)) {
		return false;
	}

	return !kind || offset === 0 || /[\s,(]/.test(text[offset - 1]);
}

/**
 * Whether the value an offset of a text stands in is empty, as where a new value is to start: only
 * white space stands between the commas or line ends around it.
 * @param text The text.
 * @param offset The offset.
 * @returns `true` in an empty value.
 */
function _isAtEmptyValue(text: string, offset: number): boolean {
	const before = text.slice(0, offset);
	const after = text.slice(offset);
	const start = Math.max(before.lastIndexOf(','), before.lastIndexOf('\n')) + 1;
	const end = after.search(/[,\n]/);

	return (before.slice(start) + after.slice(0, end < 0 ? undefined : end)).trim() === '';
}

/**
 * Whether only white space stands between an offset of a text and the end of its line.
 * @param text The text.
 * @param offset The offset.
 * @returns `true` at the end of a line.
 */
function _atLineEnd(text: string, offset: number): boolean {
	const end = text.indexOf('\n', offset);

	return text.slice(offset, end < 0 ? undefined : end).trim() === '';
}

/**
 * Show the text in the element of the editor whenever it, its tokens or its problems change, and
 * keep the selection where it stood while the editor has the focus.
 * @param rootRef The element.
 * @param shown The text shown.
 * @param selectionRef The selection, put back after the element is rendered.
 * @param inferred The values the reasoner infers, where they follow the text on its line.
 */
function useRenderedText(rootRef: RefObject<HTMLDivElement | null>, shown: TypedValueText, selectionRef: RefObject<ValueTextSelection>, inferred: ValueTextContent | undefined): void {
	const signature = JSON.stringify([getValueTextSignature(shown, inferred), shown.problems]);

	useLayoutEffect(() => {
		const root = rootRef.current;

		if (!root) {
			return;
		}

		renderValueText(root, shown.text, shown.tokens, shown.problems, inferred);

		const focused = root.ownerDocument.activeElement;

		if (focused === root) {
			setValueTextSelection(root, selectionRef.current);
		}

		// The line of the caret keeps its mark while the focus is beside the editor, as in the annotation picker it anchors.
		if (focused === root || (focused !== root.parentElement && root.parentElement?.contains(focused))) {
			markCurrentLine(root, selectionRef.current.focus);
		}
		// The text is told by its signature, which changes whenever what is shown does.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [signature]);
}

/**
 * Follow the caret of the editor: frame the line that holds it while the editor has the focus,
 * and close the completions once the caret moved without typing.
 * @param rootRef The element of the editor.
 * @param selectionRef The selection, kept as the caret moves.
 * @param completions The completions.
 * @param setCaret Tells where the caret stands.
 */
function useCurrentLine(rootRef: RefObject<HTMLDivElement | null>, selectionRef: RefObject<ValueTextSelection>, completions: ManchesterCompletionState, setCaret: (caret: number) => void): void {
	useEffect(() => {
		const follow = (): void => {
			const root = rootRef.current;

			if (root && root.ownerDocument.activeElement === root) {
				keepCaretBeforeInferred(root);
			}

			const selection = root && root.ownerDocument.activeElement === root ? getValueTextSelection(root) : undefined;

			if (!root || !selection) {
				return;
			}

			if (selection.focus !== selectionRef.current.focus) {
				setCaret(selection.focus);
				completions.setOpen(false);
			}

			selectionRef.current = selection;
			markCurrentLine(root, selection.focus);
		};

		document.addEventListener('selectionchange', follow);

		return () => document.removeEventListener('selectionchange', follow);
	});
}

/**
 * The text a value is shown by in the text of the values of its row: its name or expression as the
 * document writes it, the name it was typed as, or, where neither is known, as for a value the
 * reasoner infers, its label where it can stand without quotes, else its prefixed name or IRI.
 * @param entry The value.
 * @param namespaces The prefixes of the document.
 * @returns The text and its tokens.
 */
export function getValueTextExpression(entry: Pick<ValueTextEntry, 'value' | 'view'>, namespaces: readonly NamespaceData[]): ManchesterExpressionData {
	const { value, view } = entry;
	const known = value.kind === 'written' ? view.manchester : value.name ?? value.node?.manchester;

	if (known) {
		return known;
	}

	const iri = view.term.value;
	const text = view.term.termType === 'NamedNode' ? _nameOf(view.term, view.label, namespaces) : `_:${iri}`;

	return { text, tokens: [{ kind: 'entity', range: { start: 0, end: text.length }, iri }] };
}

/**
 * The name of a resource whose name in the Manchester syntax is not known: its label where it can
 * stand without quotes, else its prefixed name, else its IRI.
 * @param resource The resource.
 * @param label The label of the resource, where it has one.
 * @param namespaces The prefixes of the document.
 * @returns The name.
 */
function _nameOf(resource: NamedNode, label: string | undefined, namespaces: readonly NamespaceData[]): string {
	if (label && isShownUnquoted(label)) {
		return label;
	}

	return getPrefixedNameIn(namespaces)(resource) ?? `<${resource.value}>`;
}

/**
 * The text of the literal a value is turned into: the value as it is written, an IRI or a quoted
 * name without its angle brackets or quotes.
 * @param value The text of the value.
 * @returns The text of the literal.
 */
function _literalTextOf(value: string): string {
	return /^(<[^>]*>|'.*'|".*")$/s.test(value) ? value.slice(1, -1) : value;
}

/**
 * Whether typing turned a text into another by a comma that ends a value, just before the caret.
 * @param before The text before.
 * @param after The text typed.
 * @param caret Where the caret stands in the text typed.
 * @returns `true` where the comma separates values.
 */
function _typedSeparator(before: string, after: string, caret: number): boolean {
	return caret > 0 && after.length === before.length + 1 && after.slice(0, caret - 1) + after.slice(caret) === before && isValueTextSeparatorAt(after, caret - 1);
}
