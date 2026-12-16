import { ClipboardEvent, CSSProperties, DragEvent, FocusEvent, KeyboardEvent, MouseEvent, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { VscodeTextfield } from '@vscode-elements/elements';
import { ResourceOptionData, TermData, TermSearchStatement, TermSearchTargetType } from '../form-editor-model';
import { ValueInputSelection } from '../state/value-input-selection';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { ContextMenuActions } from '../state/context-menu-target';
import { useValueBoxMenu } from '../hooks/use-value-box-menu';
import { Menu } from './menu';
import { VALUE_BOX_FOCUS_EVENT } from './focus-stops';
import { NewValueTypeMarker } from './new-value-type-marker';
import { LiteralAnnotationPickerSelection } from './literal-annotation-picker-items';
import { focusRowField, getRowsOf, putCaretAtEnd } from './row-focus';
import { TermPicker } from './term-picker';
import { ResourceValue } from './resource-value';
import { useKeyLabels } from '../state/form-editor-context';

/**
 * Where the input of a box stands among its values.
 */
type InputPlace = 'inside' | 'before-block' | 'after-block' | 'end';

/**
 * The classes of a box that tell where its input stands, with their leading space.
 */
const INPUT_PLACE_CLASSES: Readonly<Record<InputPlace, string>> = {
	'inside': ' is-input-inside',
	'before-block': ' is-input-inside is-input-before-block',
	'after-block': ' is-input-after-block',
	'end': ''
};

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
 * A value of a box: a resource it edits, by its index among the values of the statement, or one
 * the reasoner infers, which has no index there and only reads.
 */
type BoxValue = Omit<ResourceValueEntry, 'index'> & { index?: number };

/**
 * The state of the pills being dragged, from the start of the drag to the drop: the pill pressed,
 * with the other values selected along with it, and where they would drop.
 */
interface PillDragState {
	/**
	 * The place of the first value dragged among the values.
	 */
	start: number;

	/**
	 * The place after the last value dragged.
	 */
	end: number;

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
	 * only read: the caret and the selection take them as they take the others, and Copy copies
	 * them, but nothing removes, moves or edits them. A value typed among them goes in after the
	 * values the box edits.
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
	 * Called to move values together to another place among the values; absent where the values
	 * cannot be moved.
	 * @param from The indexes of the values among the values of the statement, in order.
	 * @param to The index the first of them has afterwards.
	 */
	onMove?: (from: readonly number[], to: number) => void;

	/**
	 * Called to put values on the clipboard, as Copy and Cut do; absent where the values are not
	 * copied as Turtle.
	 * @param positions The places of the values among the values of the box, in order.
	 */
	onCopy?: (positions: readonly number[]) => void;

	/**
	 * Called with text pasted into the empty input, to add the values it states where the caret
	 * stands, or else to take it as typed text; absent where pasted text goes into the input as it is.
	 * @param text The text.
	 * @param at The gap the input stands in.
	 */
	onPaste?: (text: string, at: number) => void;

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

	/**
	 * The commands of a value that reach beyond the box, as Reveal in Editor and Go to Definition,
	 * which its context menu offers.
	 * @param position The place of the value among the values of the box.
	 */
	valueActionsOf?: (position: number) => Pick<ContextMenuActions, 'revealInEditor' | 'goToDefinition' | 'copyIri'>;

	/**
	 * The commands of the box that reach beyond it, which its context menu offers where no value is
	 * at the caret.
	 */
	boxActions?: Pick<ContextMenuActions, 'revealInEditor'>;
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
 * the caret after it. Copy and Cut put the selected values on the clipboard as Turtle, and text
 * pasted into the empty input goes in as the values it states. A click puts the caret into the gap
 * nearest to it, beside a pill on its nearer side, dragging from a gap selects the values passed,
 * and a double click on a pill edits it in place. Where the values can be moved, a pill, or the
 * selection it belongs to, is dragged to another place among the pills, an accent bar showing where
 * it is dropped. What a move or the clipboard did is told to screen readers.
 * @param props The resources and their callbacks.
 * @returns The box.
 */
export function ResourceValues(props: ResourceValuesProps): React.JSX.Element {
	const keyLabels = useKeyLabels();
	const { resources, inferred = [], targetType, statement, pendingText, placeholder, onPendingInput, onPick, onCreate, newValueType, readOnly = false, renderBlock, listItems = false, editing } = props;
	const boxRef = useRef<HTMLSpanElement>(null);
	const items = useRef<(HTMLElement | null)[]>([]);
	const fieldRef = useRef<VscodeTextfield>(null);
	const [drag, setDrag] = useState<PillDragState>();
	const [focused, setFocused] = useState(false);
	const [selection, setSelection] = useState<ValueInputSelection>();
	const [announcement, setAnnouncement] = useState('');
	// The caret a press on a selected pill puts down once the press ends without a drag.
	const deferredCaret = useRef<ValueInputSelection>(undefined);
	const present = useMemo(() => _presentOf(resources), [resources]);
	// The values the box edits come first, those inferred after them; the caret goes among them all.
	const editable = resources.length;
	const values: readonly BoxValue[] = useMemo(() => [...resources, ...inferred.map(view => ({ view }))], [resources, inferred]);
	const count = values.length;
	const blocks = resources.map(({ view }, position) => renderBlock?.(view, position));
	const current = (selection ?? ValueInputSelection.at(count)).clampedTo(count);
	const insertion = editing ?? current.caret;
	// A value typed among the inferred values goes in after the values the box edits.
	const at = Math.min(insertion, editable);
	// The kind of the value the typed text makes, which the input offers to change while text is typed into it.
	const typing = newValueType !== undefined && focused && !readOnly && pendingText !== '';
	// While the input has the focus, a box that adds resources shows that kind, which the type of typed text then takes over.
	const showsKind = focused && !typing && !listItems && targetType !== undefined;

	useCaretFollowing({ count: editable, editing, boxRef, setSelection });
	useAutoFocus(props.autoFocus === true, fieldRef);
	useFocusAtGap(boxRef, fieldRef, setSelection);

	const actions: BoxActionContext = { props, values, editable, current, count, setSelection, announce: setAnnouncement };

	const handleFieldKeyDown = (event: KeyboardEvent<VscodeTextfield>): void => {
		_handleFieldKey(event, { ...actions, blocks, items: items.current });
	};

	const handleClipboard = (event: ClipboardEvent<HTMLSpanElement>): void => {
		_handleClipboard(event, actions);
	};

	// The type shows while the input has the focus, or the annotation picker the type opened.
	const trackFocus = (event: FocusEvent<HTMLSpanElement>): void => {
		const target = event.target as Element;

		setFocused(target === fieldRef.current || _closestInBox(event.currentTarget, target, '.combobox-suffix, .resource-values-end') !== null);
	};

	// The caret and the selection stay only while a pill is pressed or the list of the input has the focus; anywhere else, also in a block, they go.
	const loseFocus = (event: FocusEvent<HTMLSpanElement>): void => {
		const next = event.relatedTarget;
		const staysInField = next instanceof Element && (_closestInBox(event.currentTarget, next, '.combobox, .resource-values-end') !== null || (_isPressedPill(next) && next.closest('.resource-values') === event.currentTarget));

		if (!staysInField) {
			setFocused(false);
			setSelection(undefined);
		}
	};

	const handleMouseDown = (event: MouseEvent<HTMLSpanElement>): void => {
		const target = event.target as Element;
		// The input takes the room after the pills, so a press there is a press in the gap it stands in.
		const onField = target === fieldRef.current;

		// The list and the type of the input and the blocks of this box take their own presses, and a box nested in a block takes its own.
		if (event.button !== 0 || target.closest('.resource-values') !== event.currentTarget || (!onField && _closestInBox(event.currentTarget, target, '.combobox, .resource-values-block, .resource-values-end > *'))) {
			return;
		}

		const draggable = _closestInBox(event.currentTarget, target, '[draggable="true"]') !== null;
		const gapAt = (x: number, y: number, under: Element): number => _gapAt(items.current.slice(0, count), under, x, y);

		// Typed text keeps the caret, as the arrows do not move it either.
		if (pendingText === '' && editing === undefined) {
			const pressed = current.movedTo(onField ? insertion : gapAt(event.clientX, event.clientY, target), event.shiftKey, count);
			const onSelection = draggable && !event.shiftKey && current.includes(items.current.findIndex(item => item?.contains(target)));

			// A press on a selected pill keeps the selection, which a drag moves, until the press ends.
			deferredCaret.current = onSelection ? pressed : undefined;

			if (!onSelection) {
				setSelection(pressed);
			}

			if (!draggable) {
				_followPointer(pressed, gapAt, setSelection);
			}
		}

		// The input takes the focus from its own press. A pill keeps the press, which starts a drag; the pill holds the focus meanwhile and gives it back to the input when the press ends.
		if (onField || draggable) {
			return;
		}

		event.preventDefault();
		fieldRef.current?.focus();
	};

	const endPress = (): void => {
		if (deferredCaret.current) {
			setSelection(deferredCaret.current);
			deferredCaret.current = undefined;
		}

		focusFieldAfterPress();
	};

	const focusFieldAfterPress = (): void => {
		const active = document.activeElement;

		if (active && _isPressedPill(active) && active.closest('.resource-values') === boxRef.current) {
			fieldRef.current?.focus();
		}
	};

	const editOnDoubleClick = (position: number) => (): void => {
		if (props.onEdit && !readOnly && pendingText === '' && editing === undefined && position < editable && resources[position].view.term.termType === 'NamedNode') {
			props.onEdit(position);
		}
	};

	const dragHandlersOf = (position: number) => _dragHandlersOf({ ...actions, position, drag, setDrag, startDrag: () => { deferredCaret.current = undefined; } });

	const ownLines = values.map((entry, position) => blocks[position] !== undefined || entry.comment !== undefined);
	const touched = focused && current.isEmpty && pendingText === '' && editing === undefined ? _touchedBy(insertion, count) : undefined;
	const menu = useValueBoxMenu({ boxRef, items, fieldRef, editable, count, caret: insertion, touched, readOnly: readOnly || editing !== undefined, setSelection, removeAt: position => props.onRemove([resources[position].index]), onCopy: props.onCopy, onPaste: props.onPaste, onStartNode: props.onStartNode, valueActionsOf: props.valueActionsOf, boxActions: props.boxActions });
	const caretClassOf = (position: number): string => [position === touched ? 'is-at-caret' : '', position === menu.marked ? 'is-menu-target' : ''].filter(Boolean).join(' ');

	const place = _inputPlaceOf(insertion, count, ownLines, blocks);
	// The type of the typed text, or the kind of the values, stands at the end of the text of the input, or at the end of the box where the input stands among the values and takes no more room than its text.
	const kind = typing ? <NewValueTypeMarker {...newValueType} onDone={() => _focusAtEnd(fieldRef.current)} /> : showsKind && <span className="literal-field-annotation resource-values-type" aria-hidden="true">resource</span>;
	const kindAtEnd = place === 'inside';

	const style = {
		'--input-order': insertion >= count ? 2 * count + 1 : 2 * insertion - 1,
		'--input-chars': pendingText.length
	} as CSSProperties;

	return (
		<span ref={boxRef} className={`resource-values${INPUT_PLACE_CLASSES[place]}${editing !== undefined ? ' is-editing-value' : ''}`} style={style} data-caret={insertion} data-count={count} data-stop-gaps={_stopGapsOf(blocks, count).join(' ')} onMouseDown={handleMouseDown} onMouseUp={endPress} onDragEnd={focusFieldAfterPress} onFocus={trackFocus} onBlur={loseFocus} onCopy={handleClipboard} onCut={handleClipboard} onPaste={handleClipboard} onContextMenu={menu.onContextMenu}>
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
					<span key={index} {...indexAttribute} className={[_dropClassOf(drag, position, editable), selected.trim(), ..._selectionBandClassesOf(current, position, ownLines), drag && position >= drag.start && position < drag.end ? 'is-dragged' : '', caretClassOf(position)].filter(Boolean).join(' ') || undefined} style={comment ? undefined : order} ref={element => { items.current[position] = element; }} onDoubleClick={editOnDoubleClick(position)} {...dragHandlersOf(position)}>
						<ResourceValue view={view} />
					</span>
				);

				// A pill with a comment takes a line of its own, under its comment, which is not dragged with it.
				return comment ? <span key={index} className="resource-value-line" style={order} data-position={position}>{comment}{pill}</span> : pill;
			})}
			{inferred.map((view, offset) => {
				const position = editable + offset;
				const classes = [current.includes(position) ? 'is-selected' : '', ..._selectionBandClassesOf(current, position, ownLines), caretClassOf(position)].filter(Boolean);

				return (
					<span key={`inferred-${view.term.value}`} className={classes.join(' ') || undefined} style={{ order: 2 * position }} data-inferred-index={offset} ref={element => { items.current[position] = element; }}>
						<ResourceValue view={view} />
					</span>
				);
			})}
			<TermPicker
				targetType={targetType}
				statement={statement}
				exclude={present}
				text={pendingText}
				onTextChange={text => onPendingInput(text, fieldRef.current?.wrappedElement?.selectionStart ?? text.length, at)}
				onPick={option => onPick(option, at)}
				onCreate={() => onCreate(at)}
				onKeyDown={handleFieldKeyDown}
				label="New value"
				placeholder={placeholder}
				readOnly={readOnly}
				className="is-new"
				fieldRef={fieldRef}
				suffix={kindAtEnd ? undefined : kind}
			/>
			{kindAtEnd && kind && <span className="resource-values-end" style={{ order: 2 * count + 1 }}>{kind}</span>}
			<span className="resource-values-status" role="status" aria-live="polite">{announcement}</span>
			{menu.target && <Menu control={menu.control} label="Actions for the value" groups={getContextMenuGroups(menu.target, keyLabels)} />}
		</span>
	);
}

/**
 * What the keys, the clipboard and the drags of a box act on.
 */
interface BoxActionContext {
	/**
	 * The properties of the box.
	 */
	props: ResourceValuesProps;

	/**
	 * The values of the box, those it edits before those inferred.
	 */
	values: readonly BoxValue[];

	/**
	 * The number of values the box edits, which stand before those inferred.
	 */
	editable: number;

	/**
	 * The caret and the selection.
	 */
	current: ValueInputSelection;

	/**
	 * The number of values, inferred ones included.
	 */
	count: number;

	/**
	 * Replace the caret and the selection.
	 */
	setSelection: (selection: ValueInputSelection) => void;

	/**
	 * Tell screen readers what was done.
	 */
	announce: (message: string) => void;
}

/**
 * What the keys of the input of a box act on.
 */
interface FieldKeyContext extends BoxActionContext {
	/**
	 * The values that stand as blocks, by their place; `undefined` for a pill.
	 */
	blocks: readonly ReactNode[];

	/**
	 * The elements of the values, by their place.
	 */
	items: readonly (HTMLElement | null)[];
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
		props.onStartNode(Math.min(collapsed.caret, context.editable));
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
 * Ctrl+→ are left to the commands that move to the predicate of the row or into its values, as is ←
 * before the first value.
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

	// ← before the first value goes on to the form, which moves the focus to the predicate of the row.
	if (step < 0 && !command && !event.shiftKey && !event.altKey && current.isEmpty && current.caret === 0) {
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
	const { props, current, editable, count, blocks, setSelection } = context;

	if (!current.isEmpty) {
		const indexes = _editedIndexesOf(context, current.start, current.end);

		if (indexes.length > 0) {
			props.onRemove(indexes);
			setSelection(ValueInputSelection.at(current.start));
		}

		return;
	}

	const position = direction < 0 ? current.caret - 1 : current.caret;

	// An inferred value only reads.
	if (position < 0 || position >= editable) {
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
 * The indexes among the values of the statement of the values of a range of a box that it edits,
 * leaving out those inferred.
 * @param context The box.
 * @param start The place of the first value.
 * @param end The place after the last value.
 * @returns The indexes, in order.
 */
function _editedIndexesOf(context: BoxActionContext, start: number, end: number): number[] {
	return context.values.slice(start, end).flatMap(entry => entry.index !== undefined ? [entry.index] : []);
}

/**
 * Move the selected values one place, as Alt with an arrow does, the selection going with them;
 * the values inferred stay where they are, and the values edited do not pass them.
 * @param context What the key acts on.
 * @param step `-1` back, `1` forward.
 */
function _moveSelection(context: FieldKeyContext, step: -1 | 1): void {
	const { props, current, editable, setSelection } = context;
	// The value beside the selection goes to its other side.
	const position = step > 0 ? current.end : current.start - 1;
	const move = !current.isEmpty && position >= 0 && position < editable ? _moveOf(props.resources, position, position + 1, step > 0 ? current.start : current.end) : undefined;

	if (props.onMove && move) {
		props.onMove(move.from, move.to);
		setSelection(current.shiftedBy(step));
		context.announce(`Moved ${_namesOf(context.values, current.start, current.end)} to place ${current.start + step + 1} of ${editable}`);
	}
}

/**
 * Put the selected values on the clipboard, as Copy does, and remove them, as Cut does, or add the
 * values pasted text states where the caret stands. Text typed into the input is copied and pasted
 * as text, as is anything where the box takes no values from the clipboard; a box nested in a block
 * takes the events of its own input.
 * @param event The clipboard event.
 * @param context What the event acts on.
 */
function _handleClipboard(event: ClipboardEvent<HTMLSpanElement>, context: BoxActionContext): void {
	const { props, current, setSelection } = context;
	const target = event.target as Element;

	if (props.pendingText !== '' || props.editing !== undefined || target.closest('.resource-values') !== event.currentTarget) {
		return;
	}

	if (event.type === 'paste') {
		if (props.onPaste && !props.readOnly) {
			event.preventDefault();
			setSelection(ValueInputSelection.at(current.end));
			props.onPaste(event.clipboardData.getData('text/plain'), Math.min(current.end, context.editable));
		}

		return;
	}

	if (current.isEmpty || !props.onCopy) {
		return;
	}

	const positions = Array.from({ length: current.end - current.start }, (_, offset) => current.start + offset);
	const names = _namesOf(context.values, current.start, current.end);
	// Cut takes only the values the box edits: those inferred only read.
	const removed = event.type === 'cut' && !props.readOnly ? _editedIndexesOf(context, current.start, current.end) : [];

	event.preventDefault();
	props.onCopy(positions);

	if (removed.length > 0) {
		props.onRemove(removed);
		setSelection(ValueInputSelection.at(current.start));
		context.announce(`Cut ${names}`);
	} else {
		context.announce(`Copied ${names}`);
	}
}

/**
 * Name values for a screen reader: one value by its label, several by their number.
 * @param values The values of the box.
 * @param start The place of the first value.
 * @param end The place after the last value.
 * @returns The name.
 */
function _namesOf(values: readonly BoxValue[], start: number, end: number): string {
	if (end - start !== 1) {
		return `${end - start} values`;
	}

	const { view } = values[start];

	return view.label ?? view.prefixedName ?? view.term.value;
}

/**
 * Extend a selection as the pointer moves while the press that started it lasts, as dragging over
 * text selects it: the selection runs from where the press put the caret to the gap nearest to the
 * pointer.
 * @param pressed The selection the press made.
 * @param gapAt The gap nearest to a point, over an element.
 * @param setSelection Replaces the caret and the selection.
 */
function _followPointer(pressed: ValueInputSelection, gapAt: (x: number, y: number, under: Element) => number, setSelection: (selection: ValueInputSelection) => void): void {
	let caret = pressed.caret;

	const move = (event: globalThis.MouseEvent): void => {
		const gap = gapAt(event.clientX, event.clientY, event.target as Element);

		if (gap !== caret) {
			caret = gap;
			setSelection(new ValueInputSelection(pressed.anchor, gap));
		}
	};

	const end = (): void => {
		document.removeEventListener('mousemove', move);
		document.removeEventListener('mouseup', end);
	};

	document.addEventListener('mousemove', move);
	document.addEventListener('mouseup', end);
}

/**
 * The value the caret of a box touches, which Backspace and the commands of a value act on: the
 * value before the caret, or the first value where the caret stands at the start.
 * @param caret The gap of the caret.
 * @param count The number of values.
 * @returns The place of the value, or `undefined` for a box without values.
 */
function _touchedBy(caret: number, count: number): number | undefined {
	if (count === 0) {
		return undefined;
	}

	return caret > 0 ? caret - 1 : 0;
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
 * Move the focus into a block, as Enter on it does: into the text of a class expression, the caret
 * at its end, into the first field of the rows of its nested card, or onto the chevron of a
 * collapsed one.
 * @param block The element of the block.
 */
function _enterBlock(block: HTMLElement | null): void {
	const expression = block?.querySelector<HTMLElement>(':scope > .manchester-field > .manchester-input');

	if (expression) {
		expression.focus();
		putCaretAtEnd(expression);

		return;
	}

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
 * The handlers that drag the selected pills to another place among the pills, where the values can
 * be moved, as selected text is dragged; every pill takes the drop.
 * @param context The box, the place of the pill, the drag under way and its setter, and what to do
 * when a drag starts.
 * @returns The handlers, or none where the values cannot be moved.
 */
function _dragHandlersOf(context: BoxActionContext & { position: number; drag: PillDragState | undefined; setDrag: (drag: PillDragState | undefined) => void; startDrag: () => void }) {
	const { props, current, editable, position, drag, setDrag, setSelection } = context;
	const { resources, onMove } = props;

	if (!onMove) {
		return {};
	}

	return {
		// The selection is dragged, as selected text is; a press on any other pill puts the caret beside it.
		draggable: current.includes(position) && current.end <= editable,
		// The pill holds the focus while it is pressed, so the focus stays in the box.
		tabIndex: -1,
		onDragStart: (event: DragEvent<HTMLSpanElement>): void => {
			const dragged = { start: current.start, end: current.end };

			event.dataTransfer.effectAllowed = 'move';
			event.dataTransfer.setData('text/plain', resources.slice(dragged.start, dragged.end).map(entry => entry.view.term.value).join(' '));
			context.startDrag();
			setDrag(dragged);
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
			const move = drag?.slot !== undefined ? _moveOf(resources, drag.start, drag.end, drag.slot) : undefined;

			if (drag?.slot !== undefined && move) {
				const length = drag.end - drag.start;
				const start = drag.slot > drag.end ? drag.slot - length : drag.slot;

				event.preventDefault();
				onMove(move.from, move.to);
				setSelection(new ValueInputSelection(start, start + length));
				context.announce(`Moved ${_namesOf(resources, drag.start, drag.end)} to place ${start + 1} of ${editable}`);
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
 * The move of values that stand together into a gap among the values, as indexes among all the
 * values of the statement, which literals may share with the resources.
 * @param resources The resources of the row, in order.
 * @param start The place of the first value among the values of the box.
 * @param end The place after the last value.
 * @param slot The gap they go into, counted from the gap before the first value.
 * @returns The indexes of the values and the index the first of them has afterwards, or
 * `undefined` where the values stay where they are.
 */
function _moveOf(resources: readonly ResourceValueEntry[], start: number, end: number, slot: number): { from: number[]; to: number } | undefined {
	if (slot < 0 || slot > resources.length || (slot >= start && slot <= end)) {
		return undefined;
	}

	const from = resources.slice(start, end).map(entry => entry.index);
	const target = slot < resources.length ? resources[slot].index : resources[resources.length - 1].index + 1;

	return { from, to: target - from.filter(index => index < target).length };
}

/**
 * The class that shows where dragged pills would be dropped: an accent bar before the pill at the
 * gap, or after the last pill. No bar shows where the drop would leave the pills where they are.
 * @param drag The pills being dragged, if any.
 * @param position The place of a pill among the pills.
 * @param count The number of pills.
 * @returns The class, or `undefined`.
 */
function _dropClassOf(drag: PillDragState | undefined, position: number, count: number): string | undefined {
	if (!drag || drag.slot === undefined || (drag.slot >= drag.start && drag.slot <= drag.end)) {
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
 * The classes that make the selected pills one band, as selected text is: the band runs over the
 * gap to the selected pill after a pill, and over the gap to the caret where the caret stands
 * beside it. A pill joins only the pills on its line: a block or a pill with a comment takes a line
 * of its own.
 * @param selection The caret and the selection.
 * @param position The place of the pill.
 * @param ownLines Whether each value takes a line of its own, as a block or a pill with a comment does.
 * @returns The classes.
 */
function _selectionBandClassesOf(selection: ValueInputSelection, position: number, ownLines: readonly boolean[]): string[] {
	const joins = (other: number): boolean => selection.includes(other) && ownLines[other] === false;

	if (!joins(position)) {
		return [];
	}

	return [
		joins(position + 1) ? 'is-selection-joins-next' : '',
		selection.caret === position ? 'is-selection-reaches-caret-before' : '',
		selection.caret === position + 1 ? 'is-selection-reaches-caret-after' : ''
	].filter(Boolean);
}

/**
 * Where the input of a box stands: among the values, where it takes no more room than its text; on a
 * line of its own before the card of a node where nothing stands before it on its line; at the end
 * after the card of a node, where it shows only with the focus; or at the end after a pill.
 * @param insertion The gap the input stands in.
 * @param count The number of values.
 * @param ownLines Whether each value takes a line of its own, as a block or a pill with a comment does.
 * @param blocks The values that stand as blocks, by their place.
 * @returns The place.
 */
function _inputPlaceOf(insertion: number, count: number, ownLines: readonly boolean[], blocks: readonly ReactNode[]): InputPlace {
	if (insertion < count) {
		const startsLine = insertion === 0 || ownLines[insertion - 1];

		return blocks[insertion] !== undefined && startsLine ? 'before-block' : 'inside';
	}

	return insertion > 0 && blocks[insertion - 1] !== undefined ? 'after-block' : 'end';
}
