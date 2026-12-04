import { CSSProperties, DragEvent, FocusEvent, KeyboardEvent, MouseEvent, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { VscodeTextfield } from '@vscode-elements/elements';
import { ResourceOptionData, TermData, TermSearchStatement, TermSearchTargetType } from '../form-editor-model';
import { ValueInputSelection } from '../state/value-input-selection';
import { VALUE_BOX_FOCUS_EVENT } from './focus-stops';
import { NewValueTypeMarker } from './new-value-type-marker';
import { LiteralAnnotationPickerSelection } from './literal-annotation-picker-items';
import { focusRowField, getRowsOf } from './row-focus';
import { TermPicker } from './term-picker';
import { ValuePill } from './value-pill';

/**
 * A resource value of a row, with its index among the values of the statement.
 */
interface ResourceValueEntry {
	/**
	 * The view of the resource.
	 */
	view: TermData;

	/**
	 * The index of the value among the values of the statement.
	 */
	index: number;

	/**
	 * The comment written above the value, which puts the pill on a line of its own under it.
	 */
	comment?: ReactNode;
}

/**
 * The state of a pill being dragged, from the start of the drag to the drop: which pill it is and
 * where it would drop.
 */
interface PillDragState {
	/**
	 * The place of the pill among the pills.
	 */
	position: number;

	/**
	 * The gap among the pills it would be dropped into, counted from the gap before the first pill.
	 */
	slot?: number;
}

/**
 * The annotation picker of the text typed for a new value, which the input shows after the text,
 * and what to do when a datatype or language is picked for it.
 */
interface NewValueTypeControl {
	/**
	 * The languages of the card, which the annotation picker offers first.
	 */
	languages: readonly string[];

	/**
	 * Called with what the item picked gives the typed text.
	 */
	onPick: (selection: LiteralAnnotationPickerSelection) => void;
}

/**
 * Properties of the {@link ResourceValues} component.
 */
export interface ResourceValuesProps {
	/**
	 * The resources of the row, in order.
	 */
	resources: readonly ResourceValueEntry[];

	/**
	 * The resources the reasoner infers for the statement, shown after the others as pills that
	 * only read: they cannot be selected, removed or moved, and the caret stays before them.
	 */
	inferred?: readonly TermData[];

	/**
	 * The type of terms the input offers, such as classes for the type of a resource; none where it
	 * takes text only.
	 */
	targetType?: TermSearchTargetType;

	/**
	 * The statement the input picks values for, whose fitting terms it offers first.
	 */
	statement?: TermSearchStatement;

	/**
	 * The text typed into the input.
	 */
	pendingText: string;

	/**
	 * The hint shown in the empty input.
	 */
	placeholder: string;

	/**
	 * Called with the text of the input as it is typed, where the caret stands in it, and the gap
	 * among the values the input stands in.
	 */
	onPendingInput: (text: string, caret: number, at: number) => void;

	/**
	 * Called with a term picked from the list.
	 * @param option The term picked.
	 * @param at The gap among the values the input stands in, where the term goes.
	 */
	onPick: (option: ResourceOptionData, at: number) => void;

	/**
	 * Called when Enter takes the typed text.
	 * @param at The gap among the values the input stands in, where the term goes.
	 */
	onCreate: (at: number) => void;

	/**
	 * Called to remove values, as Backspace and Delete do.
	 * @param indexes The indexes of the values among the values of the statement.
	 */
	onRemove: (indexes: readonly number[]) => void;

	/**
	 * Called to move a value to another place among the values; absent where the values cannot be
	 * moved.
	 * @param from The index of the value.
	 * @param to The index the value has afterwards.
	 */
	onMove?: (from: number, to: number) => void;

	/**
	 * Called when `[` is typed into the empty input, to start a new blank node in the gap the input
	 * stands in; absent where the input takes no blank node.
	 */
	onStartNode?: (at: number) => void;

	/**
	 * Called when `"` is typed into the empty input, to start a literal; absent where the input
	 * takes no literal.
	 */
	onStartText?: () => void;

	/**
	 * The type of value the input makes, shown after its text while it has the focus and text;
	 * absent where the input makes only resources of one class, as the types of a resource.
	 */
	newValueType?: NewValueTypeControl;

	/**
	 * Whether the input takes the focus when it appears.
	 */
	autoFocus?: boolean;

	/**
	 * Whether the input takes no value yet, as in a row whose predicate is not picked.
	 */
	readOnly?: boolean;

	/**
	 * Renders a value that does not stand as a pill, as the nested card of a blank node, which then
	 * takes a line of its own; a pill where it gives nothing.
	 * @param view The value.
	 * @param position The place of the value among the values of the box.
	 * @returns The value, or `undefined` for a pill.
	 */
	renderBlock?: (view: TermData, position: number) => ReactNode | undefined;

	/**
	 * Whether the box holds the items of a list rather than the values of a statement, which its
	 * values tell by `data-list-item-index` instead of `data-value-index`.
	 */
	listItems?: boolean;

	/**
	 * The place of the value edited in place, whose text the input holds where the value stood.
	 */
	editing?: number;

	/**
	 * Called to edit a resource value in place, as a double click on its pill does; absent where the
	 * values cannot be edited in place.
	 * @param position The place of the value among the values of the box.
	 */
	onEdit?: (position: number) => void;

	/**
	 * Called to give up the edit of a value in place, as Escape does, which keeps the value.
	 */
	onCancelEdit?: () => void;
}

/**
 * The resources of a statement in one box, which works as a text input whose characters are the
 * values: a pill per resource, a pill with a comment on a line of its own under it, a value that
 * stands as a block, as the nested card of a blank node does, on a line of its own, the resources
 * the reasoner infers after them as pills that only read, and the input, which offers the terms of
 * the workspace that are not among the values yet, as a {@link TermPicker}, and takes a typed
 * prefixed name, `<iri>` or, where the predicate takes more than resources, text.
 *
 * The input keeps the focus throughout and stands in the gap of the caret among the values, where
 * a new value goes in; the caret shows with a selection too, as in the editors of VS Code, and both
 * go once the focus leaves the input, also into a block. The arrows, Home and End move the caret from gap to gap; with Shift they
 * select the values passed, and Ctrl+A selects them all. Backspace and Delete remove the selection,
 * else the value before or after the caret; next to a block they first select it. Alt with ← or →
 * moves the selection one place, and Enter on a block selected alone goes into it. Ctrl+↑ and Ctrl+↓
 * stop at the end of each line of pills before a block and at the end of the box, as the box tells
 * by `data-stop-gaps`, and pass through the rows of the blocks between them. Text typed into
 * the input keeps the caret until Enter takes it or Escape gives it up; typing on a selection puts
 * the caret after it. A click puts the caret into the gap nearest to it, beside a pill on its
 * nearer side, and a double click on a pill edits it in place. Where the values can be moved, a
 * pill is dragged to another place among the pills, an accent bar showing where it is dropped.
 * @param props The resources and their callbacks.
 * @returns The box.
 */
export function ResourceValues(props: ResourceValuesProps): React.JSX.Element {
	const { resources, inferred = [], targetType, statement, pendingText, placeholder, onPendingInput, onPick, onCreate, newValueType, readOnly = false, renderBlock, listItems = false, editing } = props;
	const boxRef = useRef<HTMLSpanElement>(null);
	const items = useRef<(HTMLElement | null)[]>([]);
	const fieldRef = useRef<VscodeTextfield>(null);
	const [drag, setDrag] = useState<PillDragState>();
	const [focused, setFocused] = useState(false);
	const [selection, setSelection] = useState<ValueInputSelection>();
	const present = useMemo(() => _presentOf(resources), [resources]);
	const count = resources.length;
	const blocks = resources.map(({ view }, position) => renderBlock?.(view, position));
	const current = (selection ?? ValueInputSelection.at(count)).clampedTo(count);
	const insertion = editing ?? current.caret;

	useCaretFollowing({ count, editing, boxRef, setSelection });
	useAutoFocus(props.autoFocus === true, fieldRef);
	useFocusAtGap(boxRef, fieldRef, setSelection);

	const handleFieldKeyDown = (event: KeyboardEvent<VscodeTextfield>): void => {
		_handleFieldKey(event, { props, current, count, blocks, items: items.current, setSelection });
	};

	// The type shows while the input has the focus, or the annotation picker the type opened.
	const trackFocus = (event: FocusEvent<HTMLSpanElement>): void => {
		const target = event.target as Element;

		setFocused(target === fieldRef.current || _closestInBox(event.currentTarget, target, '.combobox-suffix') !== null);
	};

	// The caret and the selection stay only while a pill is pressed or the list of the input has the focus; anywhere else, also in a block, they go.
	const loseFocus = (event: FocusEvent<HTMLSpanElement>): void => {
		const next = event.relatedTarget;
		const staysInField = next instanceof Element && (_closestInBox(event.currentTarget, next, '.combobox') !== null || (_isPressedPill(next) && next.closest('.resource-values') === event.currentTarget));

		if (!staysInField) {
			setFocused(false);
			setSelection(undefined);
		}
	};

	const handleMouseDown = (event: MouseEvent<HTMLSpanElement>): void => {
		const target = event.target as Element;

		// The input and the blocks of this box take their own presses, and a box nested in a block takes its own.
		if (event.button !== 0 || target.closest('.resource-values') !== event.currentTarget || _closestInBox(event.currentTarget, target, '.combobox, .resource-values-block')) {
			return;
		}

		// Typed text keeps the caret, as the arrows do not move it either.
		if (pendingText === '' && editing === undefined) {
			setSelection(current.movedTo(_gapAt(items.current.slice(0, count), target, event.clientX, event.clientY), event.shiftKey, count));
		}

		// A pill keeps the press, which starts a drag; the pill holds the focus meanwhile and gives it back to the input when the press ends.
		if (_closestInBox(event.currentTarget, target, '[draggable="true"]')) {
			return;
		}

		event.preventDefault();
		fieldRef.current?.focus();
	};

	const focusFieldAfterPress = (): void => {
		const active = document.activeElement;

		if (active && _isPressedPill(active) && active.closest('.resource-values') === boxRef.current) {
			fieldRef.current?.focus();
		}
	};

	const editOnDoubleClick = (position: number) => (): void => {
		if (props.onEdit && !readOnly && pendingText === '' && editing === undefined && resources[position].view.term.termType === 'NamedNode') {
			props.onEdit(position);
		}
	};

	const dragHandlersOf = (position: number) => _dragHandlersOf({ resources, position, drag, setDrag, onMove: props.onMove });

	const style = {
		'--input-order': insertion >= count ? 2 * count + 1 : 2 * insertion - 1,
		'--input-chars': pendingText.length,
		'--inferred-order': 2 * count
	} as CSSProperties;

	return (
		<span ref={boxRef} className={`resource-values${_inputPlaceClassOf(insertion, count, resources.map((entry, position) => blocks[position] !== undefined || entry.comment !== undefined), blocks)}`} style={style} data-caret={insertion} data-count={count} data-stop-gaps={_stopGapsOf(blocks, count).join(' ')} onMouseDown={handleMouseDown} onMouseUp={focusFieldAfterPress} onDragEnd={focusFieldAfterPress} onFocus={trackFocus} onBlur={loseFocus}>
			{resources.map(({ view, index, comment }, position) => {
				if (position === editing) {
					return null;
				}

				const indexAttribute = { [listItems ? 'data-list-item-index' : 'data-value-index']: index };
				const selected = current.includes(position) ? ' is-selected' : '';
				// The values keep their order around the input, which moves among them without moving in the document.
				const order = { order: 2 * position };
				const block = blocks[position];

				if (block) {
					return (
						<span key={index} {...indexAttribute} className={`resource-values-block${selected}`} style={order} data-position={position} ref={element => { items.current[position] = element; }}>
							{block}
						</span>
					);
				}

				const pill = (
					<span key={index} {...indexAttribute} className={[_dropClassOf(drag, position, count), selected.trim()].filter(Boolean).join(' ') || undefined} style={comment ? undefined : order} ref={element => { items.current[position] = element; }} onDoubleClick={editOnDoubleClick(position)} {...dragHandlersOf(position)}>
						<ValuePill view={view} />
					</span>
				);

				// A pill with a comment takes a line of its own, under its comment, which is not dragged with it.
				return comment ? <span key={index} className="value-pill-line" style={order} data-position={position}>{comment}{pill}</span> : pill;
			})}
			{inferred.map(view => <ValuePill key={`inferred-${view.term.value}`} view={view} />)}
			<TermPicker
				targetType={targetType}
				statement={statement}
				exclude={present}
				text={pendingText}
				onTextChange={text => onPendingInput(text, fieldRef.current?.wrappedElement?.selectionStart ?? text.length, insertion)}
				onPick={option => onPick(option, insertion)}
				onCreate={() => onCreate(insertion)}
				onKeyDown={handleFieldKeyDown}
				label="New value"
				placeholder={placeholder}
				readOnly={readOnly}
				className="is-new"
				fieldRef={fieldRef}
				suffix={newValueType && focused && !readOnly && pendingText !== '' ? <NewValueTypeMarker {...newValueType} onDone={() => _focusAtEnd(fieldRef.current)} /> : undefined}
			/>
		</span>
	);
}

/**
 * What the keys of the input of a box act on.
 */
interface FieldKeyContext {
	/**
	 * The properties of the box.
	 */
	props: ResourceValuesProps;

	/**
	 * The caret and the selection.
	 */
	current: ValueInputSelection;

	/**
	 * The number of values.
	 */
	count: number;

	/**
	 * The values that stand as blocks, by their place; `undefined` for a pill.
	 */
	blocks: readonly ReactNode[];

	/**
	 * The elements of the values, by their place.
	 */
	items: readonly (HTMLElement | null)[];

	/**
	 * Replace the caret and the selection.
	 */
	setSelection: (selection: ValueInputSelection) => void;
}

/**
 * Act on a key in the input of a box: Escape gives up the edit of a value in place; typed text
 * keeps the keys for itself; in the empty input `[` and `"` start a blank node and a literal, typing
 * puts the caret after the selection, and the keys of the caret move it, select and remove values.
 * @param event The key event.
 * @param context What the key acts on.
 */
function _handleFieldKey(event: KeyboardEvent<VscodeTextfield>, context: FieldKeyContext): void {
	const { props, current, setSelection } = context;
	const collapsed = current.isEmpty ? current : ValueInputSelection.at(current.end);

	if (props.editing !== undefined) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			props.onCancelEdit?.();
		}

		return;
	}

	if (props.pendingText !== '' || props.readOnly) {
		return;
	}

	if (props.onStartNode && event.key === '[') {
		event.preventDefault();
		setSelection(collapsed);
		props.onStartNode(collapsed.caret);
	} else if (props.onStartText && event.key === '"') {
		event.preventDefault();
		props.onStartText();
	} else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
		setSelection(collapsed);
	} else {
		_handleCaretKey(event, context);
	}
}

/**
 * Act on a key that moves the caret of a box, selects its values or acts on them. Ctrl+← and
 * Ctrl+→ are left to the commands that move to the predicate of the row or into its values.
 * @param event The key event.
 * @param context What the key acts on.
 */
function _handleCaretKey(event: KeyboardEvent<VscodeTextfield>, context: FieldKeyContext): void {
	const { current, count, setSelection } = context;
	const command = event.ctrlKey || event.metaKey;
	const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;

	if (step !== 0 && command && !event.shiftKey && !event.altKey) {
		return;
	}

	if (step !== 0 && event.altKey) {
		event.preventDefault();
		_moveSelection(context, step);
	} else if (step !== 0) {
		event.preventDefault();
		setSelection(current.movedBy(step, event.shiftKey, count));
	} else if (event.key === 'Home' || event.key === 'End') {
		event.preventDefault();
		setSelection(current.movedTo(event.key === 'Home' ? 0 : count, event.shiftKey, count));
	} else if (command && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'a') {
		event.preventDefault();
		setSelection(ValueInputSelection.all(count));
	} else if ((event.key === 'Backspace' || event.key === 'Delete') && !event.altKey) {
		event.preventDefault();
		_removeAtCaret(context, event.key === 'Backspace' ? -1 : 1);
	} else if (event.key === 'Enter' && current.end - current.start === 1 && context.blocks[current.start] !== undefined) {
		event.preventDefault();
		event.stopPropagation();
		setSelection(ValueInputSelection.at(current.end));
		_enterBlock(context.items[current.start]);
	} else if (event.key === 'Escape' && !current.isEmpty) {
		event.preventDefault();
		event.stopPropagation();
		setSelection(ValueInputSelection.at(current.caret));
	}
}

/**
 * Remove the selected values, or the value before or after the caret; a block next to the caret is
 * selected first, as it takes all it holds with it.
 * @param context What the key acts on.
 * @param direction `-1` for the value before the caret, `1` for the value after it.
 */
function _removeAtCaret(context: FieldKeyContext, direction: -1 | 1): void {
	const { props, current, count, blocks, setSelection } = context;

	if (!current.isEmpty) {
		props.onRemove(props.resources.slice(current.start, current.end).map(entry => entry.index));
		setSelection(ValueInputSelection.at(current.start));

		return;
	}

	const position = direction < 0 ? current.caret - 1 : current.caret;

	if (position < 0 || position >= count) {
		return;
	}

	if (blocks[position] !== undefined) {
		setSelection(current.movedBy(direction, true, count));

		return;
	}

	props.onRemove([props.resources[position].index]);
	setSelection(ValueInputSelection.at(position));
}

/**
 * Move the selected values one place, as Alt with an arrow does, the selection going with them.
 * @param context What the key acts on.
 * @param step `-1` back, `1` forward.
 */
function _moveSelection(context: FieldKeyContext, step: -1 | 1): void {
	const { props, current, count, setSelection } = context;
	// The value beside the selection goes to its other side.
	const position = step > 0 ? current.end : current.start - 1;
	const move = !current.isEmpty && position >= 0 && position < count ? _moveOf(props.resources, position, step > 0 ? current.start : current.end) : undefined;

	if (props.onMove && move) {
		props.onMove(move.from, move.to);
		setSelection(current.shiftedBy(step));
	}
}

/**
 * The gaps of a box that Ctrl+↑ and Ctrl+↓ stop at: the end of each line of pills before a block,
 * and the end of the box. A block that starts the box or follows a block has no stop before it.
 * @param blocks The values that stand as blocks, by their place; `undefined` for a pill.
 * @param count The number of values.
 * @returns The gaps, in order.
 */
function _stopGapsOf(blocks: readonly ReactNode[], count: number): number[] {
	const beforeBlocks = blocks.flatMap((block, position) => block !== undefined && position > 0 && blocks[position - 1] === undefined ? [position] : []);

	return [...beforeBlocks, count];
}

/**
 * Move the focus into a block, as Enter on it does: into the first field of the rows of its nested
 * card, or onto the chevron of a collapsed one.
 * @param block The element of the block.
 */
function _enterBlock(block: HTMLElement | null): void {
	const list = block?.querySelector<HTMLElement>('.statement-list');

	if (list && getRowsOf(list).some(row => focusRowField(row, 'value'))) {
		return;
	}

	block?.querySelector<HTMLElement>('.nested-card-chevron')?.focus();
}

/**
 * Keep the caret where a change of the values leaves it: a value that goes in where the input
 * stands puts the caret after it, as typing does in text, and a value edited in place leaves the
 * caret after it, or where it stood once it was removed.
 * @param context The number of values, the value edited in place, the box and the setter of the
 * selection.
 */
function useCaretFollowing(context: { count: number; editing: number | undefined; boxRef: React.RefObject<HTMLSpanElement | null>; setSelection: (update: (selection: ValueInputSelection | undefined) => ValueInputSelection | undefined) => void }): void {
	const { count, editing, boxRef, setSelection } = context;
	const previous = useRef({ count, editing });

	useEffect(() => {
		const before = previous.current;
		const hasFocus = boxRef.current?.contains(document.activeElement) === true;

		previous.current = { count, editing };

		if (before.editing !== undefined && editing === undefined && hasFocus) {
			const edited = before.editing;

			setSelection(() => ValueInputSelection.at(count < before.count ? edited : edited + 1));
		} else if (count > before.count) {
			setSelection(selection => selection && ValueInputSelection.at(selection.caret + count - before.count));
		}
		// Only when the number of values or the value edited changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [count, editing]);
}

/**
 * Focus the input once it has rendered the field it hands the focus to, where it is to take the
 * focus when it appears.
 * @param autoFocus Whether the input takes the focus.
 * @param fieldRef The field.
 */
function useAutoFocus(autoFocus: boolean, fieldRef: React.RefObject<VscodeTextfield | null>): void {
	useEffect(() => {
		const field = fieldRef.current;

		if (autoFocus && field) {
			void field.updateComplete.then(() => field.focus());
		}
	}, [autoFocus, fieldRef]);
}

/**
 * Take the focus at a gap the box is handed by {@link VALUE_BOX_FOCUS_EVENT}, as Ctrl+↑ and Ctrl+↓
 * do: the caret stands in the gap and the input has the focus.
 * @param boxRef The box.
 * @param fieldRef The input.
 * @param setSelection Replaces the caret and the selection.
 */
function useFocusAtGap(boxRef: React.RefObject<HTMLSpanElement | null>, fieldRef: React.RefObject<VscodeTextfield | null>, setSelection: (selection: ValueInputSelection) => void): void {
	useEffect(() => {
		const box = boxRef.current;

		if (!box) {
			return;
		}

		const listener = (event: Event): void => {
			setSelection(ValueInputSelection.at((event as CustomEvent<number>).detail));
			fieldRef.current?.focus();
		};

		box.addEventListener(VALUE_BOX_FOCUS_EVENT, listener);

		return () => box.removeEventListener(VALUE_BOX_FOCUS_EVENT, listener);
	}, [boxRef, fieldRef, setSelection]);
}

/**
 * The handlers that drag a pill to another place among the pills, where the values can be moved.
 * @param context The resources, the place of the pill, the drag under way and its setter, and what
 * moves a value.
 * @returns The handlers, or none where the values cannot be moved.
 */
function _dragHandlersOf(context: { resources: readonly ResourceValueEntry[]; position: number; drag: PillDragState | undefined; setDrag: (drag: PillDragState | undefined) => void; onMove?: (from: number, to: number) => void }) {
	const { resources, position, drag, setDrag, onMove } = context;

	if (!onMove) {
		return {};
	}

	return {
		draggable: true,
		// The pill holds the focus while it is pressed, so the focus stays in the box.
		tabIndex: -1,
		onDragStart: (event: DragEvent<HTMLSpanElement>): void => {
			event.dataTransfer.effectAllowed = 'move';
			event.dataTransfer.setData('text/plain', resources[position].view.term.value);
			setDrag({ position });
		},
		onDragOver: (event: DragEvent<HTMLSpanElement>): void => {
			if (!drag) {
				return;
			}

			const bounds = event.currentTarget.getBoundingClientRect();
			const slot = event.clientX > bounds.left + bounds.width / 2 ? position + 1 : position;

			event.preventDefault();
			event.dataTransfer.dropEffect = 'move';

			if (slot !== drag.slot) {
				setDrag({ ...drag, slot });
			}
		},
		onDrop: (event: DragEvent<HTMLSpanElement>): void => {
			const move = drag?.slot !== undefined ? _moveOf(resources, drag.position, drag.slot) : undefined;

			if (move) {
				event.preventDefault();
				onMove(move.from, move.to);
			}

			setDrag(undefined);
		},
		onDragEnd: (): void => setDrag(undefined)
	};
}

/**
 * The nearest element around an element, or the element itself, that matches a selector and
 * belongs to a box itself, not to a box nested in one of its blocks.
 * @param box The box.
 * @param element The element.
 * @param selector The selector.
 * @returns The element that matches, or `null`.
 */
function _closestInBox(box: Element, element: Element, selector: string): Element | null {
	const match = element.closest(selector);

	return match && match.closest('.resource-values') === box ? match : null;
}

/**
 * Indicate whether an element is a pill that holds the focus while it is pressed, as one that can
 * be dragged does, until the press ends and the input takes the focus back.
 * @param element The element.
 * @returns `true` for such a pill.
 */
function _isPressedPill(element: Element): boolean {
	return element.matches('[draggable="true"]');
}

/**
 * The IRIs among the values, which the input does not offer again.
 * @param resources The resources of the row.
 * @returns The IRIs.
 */
function _presentOf(resources: readonly ResourceValueEntry[]): Set<string> {
	return new Set(resources.flatMap(({ view }) => view.term.termType === 'NamedNode' ? [view.term.value] : []));
}

/**
 * The move of a value into a gap among the values, as indexes among all the values of the
 * statement, which literals may share with the resources.
 * @param resources The resources of the row, in order.
 * @param position The place of the value among the values of the box.
 * @param slot The gap it goes into, counted from the gap before the first value.
 * @returns The index of the value and the index it has afterwards, or `undefined` where the value
 * stays where it is.
 */
function _moveOf(resources: readonly ResourceValueEntry[], position: number, slot: number): { from: number; to: number } | undefined {
	if (slot < 0 || slot > resources.length || slot === position || slot === position + 1) {
		return undefined;
	}

	const from = resources[position].index;
	const target = slot < resources.length ? resources[slot].index : resources[resources.length - 1].index + 1;

	return { from, to: target > from ? target - 1 : target };
}

/**
 * The class that shows where a dragged pill would be dropped: an accent bar before the pill at the
 * gap, or after the last pill. No bar shows where the drop would leave the pill where it is.
 * @param drag The pill being dragged, if any.
 * @param position The place of a pill among the pills.
 * @param count The number of pills.
 * @returns The class, or `undefined`.
 */
function _dropClassOf(drag: PillDragState | undefined, position: number, count: number): string | undefined {
	if (!drag || drag.slot === undefined || drag.slot === drag.position || drag.slot === drag.position + 1) {
		return undefined;
	}

	if (drag.slot === position) {
		return 'is-drop-before';
	}

	return drag.slot === count && position === count - 1 ? 'is-drop-after' : undefined;
}

/**
 * Move the focus into a field with the caret after its text, as typing goes on where it stopped.
 * @param field The field.
 */
function _focusAtEnd(field: VscodeTextfield | null): void {
	field?.focus();

	const input = field?.wrappedElement;

	input?.setSelectionRange(input.value.length, input.value.length);
}

/**
 * The gap among the values a click puts the caret into: beside a pill on its nearer side, else
 * after every value that ends on a line above the point or before it on its line.
 * @param items The elements of the values, in order.
 * @param target The element clicked.
 * @param x The horizontal position of the point.
 * @param y The vertical position of the point.
 * @returns The gap, as the number of values before it.
 */
function _gapAt(items: readonly (HTMLElement | null)[], target: Element, x: number, y: number): number {
	const position = items.findIndex(item => item?.contains(target));

	if (position >= 0) {
		const bounds = items[position]!.getBoundingClientRect();

		return x < bounds.left + bounds.width / 2 ? position : position + 1;
	}

	return items.filter(item => {
		const bounds = item?.getBoundingClientRect();

		return bounds !== undefined && (bounds.bottom <= y || (bounds.top <= y && bounds.right <= x));
	}).length;
}

/**
 * The classes that tell where the input stands: among the values, where it takes no more room than
 * its text, on a line of its own before the card of a node where nothing stands before it on its
 * line, else after the value before it, or at the end after the card of a node, where it shows only
 * with the focus.
 * @param insertion The gap the input stands in.
 * @param count The number of values.
 * @param ownLines Whether each value takes a line of its own, as a block or a pill with a comment does.
 * @param blocks The values that stand as blocks, by their place.
 * @returns The classes, with their leading space, or nothing.
 */
function _inputPlaceClassOf(insertion: number, count: number, ownLines: readonly boolean[], blocks: readonly ReactNode[]): string {
	if (insertion < count) {
		const startsLine = insertion === 0 || ownLines[insertion - 1];

		return blocks[insertion] !== undefined && startsLine ? ' is-input-inside is-input-before-block' : ' is-input-inside';
	}

	return insertion > 0 && blocks[insertion - 1] !== undefined ? ' is-input-after-block' : '';
}
