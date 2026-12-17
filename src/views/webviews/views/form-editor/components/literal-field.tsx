import { ChangeEvent, FocusEvent, KeyboardEvent, useId, useRef, useState } from 'react';
import { FormEditorCommand } from '../form-editor-command';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { AutoSizeTextarea } from './auto-size-textarea';
import { useFormEditorContext, useKeyLabels } from '../state/form-editor-context';
import { useLiteralAnnotationPicker } from '../hooks/use-literal-annotation-picker';
import { TermSearchStatement } from '../form-editor-model';
import { LiteralAnnotation } from '../state/literal-annotation';
import { LiteralAnnotationData } from './datatype-labels';
import { LiteralAnnotationButton } from './literal-annotation-button';
import { LiteralAnnotationPicker } from './literal-annotation-picker';
import { LiteralAnnotationPickerSelection } from './literal-annotation-picker-items';
import { MarkdownLiteralText } from './markdown-literal-text';
import { Menu } from './menu';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { LiteralMenuActions, useLiteralMenu } from '../hooks/use-literal-menu';

/**
 * The annotation a plain string shows while its value has the focus, which chooses a datatype for it.
 */
const PLAIN_ANNOTATION: LiteralAnnotationData = { text: 'string', tooltip: 'Choose a datatype or language', accessibleName: 'Datatype string, change' };

/**
 * Properties of the {@link LiteralField} component.
 */
export interface LiteralFieldProps {
	/**
	 * The index of the value among the values of its statement.
	 */
	index: number;

	/**
	 * The text of the literal.
	 */
	text: string;

	/**
	 * The annotation of the literal as its field shows it after the text; none for a plain string.
	 */
	annotation?: LiteralAnnotationData;

	/**
	 * The language or datatype of the literal, which the annotation picker highlights.
	 */
	current: LiteralAnnotation;

	/**
	 * What an empty value shows: the text a value of its datatype is written as.
	 */
	placeholder: string;

	/**
	 * Why the text does not fit the datatype, shown under the value.
	 */
	problem?: string;

	/**
	 * The annotation of the datatype a plain string looks like a value of, which the focused value
	 * shows in place of its own annotation and Tab or a click accepts.
	 */
	suggestion?: LiteralAnnotationData;

	/**
	 * Whether the value is a number, written in the editor font.
	 */
	numeric: boolean;

	/**
	 * The languages of the card, which the annotation picker offers first.
	 */
	languages: readonly string[];

	/**
	 * The statement of the literal, whose predicate ranks the datatypes and languages its schema
	 * expects and the document uses with it first.
	 */
	statement?: TermSearchStatement;

	/**
	 * Whether the text of the value is Markdown, rendered at rest and edited as formatted text.
	 */
	markdown?: boolean;

	/**
	 * Whether the annotation picker offers to make the value a resource.
	 */
	offersResource: boolean;

	/**
	 * The IRI the label gives its resource, as the form writes it, which the annotation picker
	 * offers to rename the resource to; absent for a value that is no such label.
	 */
	renameTo?: string;

	/**
	 * Called with the text as it is typed.
	 */
	onInput: (text: string) => void;

	/**
	 * Called when the value is finished for the field of a new value, as Ctrl+Enter does.
	 */
	onFinish: () => void;

	/**
	 * Called when the value is left for the field of a new value, as Escape does.
	 */
	onLeave: () => void;

	/**
	 * Called when an empty value is removed, as Backspace does.
	 */
	onRemove: () => void;

	/**
	 * Called with what the item picked from the annotation picker gives the literal.
	 */
	onAnnotationPick: (selection: LiteralAnnotationPickerSelection) => void;

	/**
	 * Called when the suggested datatype is accepted, as Tab does.
	 */
	onAcceptSuggestion: () => void;

	/**
	 * The commands of the context menu of the value that its row takes, besides Paste, which the
	 * field takes itself.
	 */
	menuActions?: LiteralMenuActions;
}

/**
 * A literal being edited: a text area laid over a hidden copy of its text, which gives the area its
 * height and puts the annotation of the literal at the bottom right of the field, at the end of the
 * last line of the text, or on a line of its own where that line leaves no room for it. The whole
 * text shows, at rest as with the focus, so no text is cut without a hint, and the annotation stays
 * where it is as the field takes the focus. A language tag shows at rest; a datatype shows only while the
 * field has the focus or its text does not fit it. A plain string shows `string` while it has the focus and text, or the datatype its text looks like a value of, such as `date?`, which
 * Tab or a click accepts and nothing applies by itself; both ignore the pointer for a moment as
 * they appear, so a click meant for the text does not land on them. A text that does not fit the datatype shows the annotation and the reason
 * under the value in the colour of errors. The annotation opens the annotation picker, as Ctrl+.
 * does; for a label it also offers the IRI the label gives its resource. Ctrl+Enter, which adds a property elsewhere in the form, finishes the value here. The text
 * of a value whose property takes Markdown is rendered at rest and edited as formatted text in
 * place of the text area, its annotation after it. A right-click on the field, or Shift+F10 in it,
 * opens the context menu of the value.
 * @param props The literal and its callbacks.
 * @returns The field.
 */
export function LiteralField(props: LiteralFieldProps): React.JSX.Element {
	const keyLabels = useKeyLabels();
	const { index, text, annotation, current, placeholder, problem, suggestion, numeric, languages, statement, markdown = false, offersResource, renameTo, onInput, onFinish, onLeave, onRemove, onAnnotationPick, onAcceptSuggestion } = props;
	const { filterText } = useFormEditorContext();
	const [focused, setFocused] = useState(false);
	const fieldRef = useRef<HTMLSpanElement>(null);
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const markdownRef = useRef<HTMLDivElement>(null);
	const focusText = (): void => (inputRef.current ?? markdownRef.current)?.focus();
	// An empty text is not finished, as it is no value yet.
	const finishText = (): void => {
		if (text !== '') {
			onFinish();
		}
	};
	const problemId = useId();
	const listId = useId();
	const menu = useLiteralMenu(fieldRef, inputRef, !markdown, props.menuActions ?? {}, onInput);
	const picker = useLiteralAnnotationPicker({ current, languages, resourceItemPosition: offersResource ? 'last' : undefined, renameTo, statement, onPick: onAnnotationPick, onDone: focusText });
	const suggested = focused && !picker.open ? suggestion : undefined;
	// A language tag shows at rest, a datatype only with the focus or a text that does not fit it; a
	// plain string shows string once it has text, so focusing an empty value shows the placeholder only.
	const shownAnnotation = focused
		? annotation ?? (text !== '' ? PLAIN_ANNOTATION : undefined)
		: current.language !== undefined || problem !== undefined ? annotation : undefined;

	const handleBlur = (event: FocusEvent<HTMLSpanElement>): void => {
		if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
			setFocused(false);
			picker.close();
		}
	};

	// The filter of the picker takes the focus as it opens, and gives it back to the text as the annotation closes it.
	const togglePicker = (): void => {
		if (picker.open) {
			focusText();
		}

		picker.toggle();
	};

	// The key that adds a property elsewhere finishes the value in its text; Ctrl+. opens and closes the annotation picker.
	useFormEditorCommand(fieldRef, (command: FormEditorCommand, target: Element): boolean => {
		if (command === 'openAnnotationPicker') {
			togglePicker();

			return true;
		}

		if (command !== 'insertBelow' || !(target === inputRef.current || markdownRef.current?.contains(target))) {
			return false;
		}

		finishText();

		return true;
	});

	const annotationButton = suggested
		? <LiteralAnnotationButton key={suggested.text} annotation={suggested} variant="is-suggestion" guarded onAct={onAcceptSuggestion} />
		: shownAnnotation && <LiteralAnnotationButton key={shownAnnotation.text} annotation={shownAnnotation} problem={problem} shortcut={keyLabels.of('openAnnotationPicker')} guarded={annotation === undefined} onAct={togglePicker} />;
	const classes = ['literal-field', ...(focused ? ['is-focused'] : []), ...(problem ? ['is-problem'] : []), ...(numeric ? ['is-numeric'] : []), ...(markdown ? ['is-markdown'] : [])];
	const label = `Value ${index + 1}`;

	const textOfField = markdown
		? (
			<>
				<MarkdownLiteralText label={label} text={text} placeholder={placeholder} highlight={filterText} textRef={markdownRef} onInput={onInput} onFinish={finishText} onLeave={onLeave} onRemove={onRemove} />
				{annotationButton}
			</>
		)
		: (
			<AutoSizeTextarea
				className="literal-field-text"
				inputClassName="literal-field-input"
				inputRef={inputRef}
				value={text}
				placeholder={placeholder}
				highlight={filterText}
				aria-label={label}
				aria-invalid={problem !== undefined}
				aria-describedby={problem ? problemId : undefined}
				onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onInput(event.currentTarget.value)}
				onKeyDown={event => _handleKeyDown(event, props)}
			>
				{annotationButton}
			</AutoSizeTextarea>
		);

	return (
		<span ref={fieldRef} className={classes.join(' ')} data-value-index={index} onFocus={() => setFocused(true)} onBlur={handleBlur} onContextMenu={menu.control.openOnContextMenu}>
			<span className="literal-field-box input-field">{textOfField}</span>
			{problem && <span id={problemId} className="literal-field-problem">{problem}</span>}
			{picker.open && <LiteralAnnotationPicker picker={picker} listId={listId} />}
			<Menu control={menu.control} label={`Actions for ${label}`} groups={getContextMenuGroups(menu.target, keyLabels)} />
		</span>
	);
}

/**
 * Handle a key pressed in the text of a literal: Enter breaks the line, kept from the row, which
 * would go on to the next row, while Ctrl+Enter, which finishes the value as a command of the form,
 * and Alt+Enter, which adds a property after the row, type nothing; Tab accepts the suggested
 * datatype, where there is one; Backspace removes an empty value; Escape goes to the field of a new
 * value. The arrows are left to the text and, at its edges, to the form, which moves the focus.
 * @param event The event.
 * @param props The literal and its callbacks.
 */
function _handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, props: LiteralFieldProps): void {
	if (event.nativeEvent.isComposing) {
		return;
	}

	const { text, suggestion, onLeave, onRemove, onAcceptSuggestion } = props;

	if (event.key === 'Tab' && !event.shiftKey && suggestion) {
		event.preventDefault();
		onAcceptSuggestion();
	} else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey || event.altKey)) {
		// The command reaches the form by the key, which goes on up to the webview.
		event.preventDefault();
	} else if (event.key === 'Enter') {
		event.stopPropagation();
	} else if (event.key === 'Backspace' && text === '') {
		event.preventDefault();
		onRemove();
	} else if (event.key === 'Escape') {
		event.preventDefault();
		event.stopPropagation();
		onLeave();
	}
}
