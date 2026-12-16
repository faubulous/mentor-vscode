import { Literal } from '@rdfjs/types';
import { useId } from 'react';
import { ClassExpressionKind, ManchesterExpressionData, TermSearchTargetType } from '../form-editor-model';
import { FormEditorCommand } from '../form-editor-command';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useLiteralAnnotationPicker } from '../hooks/use-literal-annotation-picker';
import { ValueStarts, ValueTextEditing, ValueTextEntry, useValueTextEditor } from '../hooks/use-value-text-editor';
import { useFormEditorContext, useKeyLabels } from '../state/form-editor-context';
import { DefaultValueType, getDefaultAnnotation } from '../state/new-value-type';
import { LiteralAnnotation } from '../state/literal-annotation';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getLiteralAnnotationData, getPrefixedNameIn, LiteralAnnotationData } from './datatype-labels';
import { EditedRow } from './edited-row';
import { LiteralAnnotationButton } from './literal-annotation-button';
import { LiteralAnnotationPicker } from './literal-annotation-picker';
import { LiteralAnnotationPickerSelection } from './literal-annotation-picker-items';
import { ManchesterCompletionList } from './manchester-completion-list';
import { ValueText } from './value-text';

/**
 * The annotation of the values of the text at the end of the line that holds the caret: they are
 * resources, which the annotation picker turns into literals as it turns literals into resources.
 */
const RESOURCE_ANNOTATION: LiteralAnnotationData = { text: 'resource', tooltip: 'Resource: pick a language or datatype to make the value a literal', accessibleName: 'Resource, change' };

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
	 * What `[` and `"` typed where a value is to start start, where the row takes them; a row that
	 * starts literals turns its values into literals as well.
	 */
	starts?: ValueStarts;

	/**
	 * The resources the reasoner infers for the row, which follow the text on its line, in italics,
	 * and cannot be edited; on a line of their own where the values stand on lines of their own.
	 */
	inferred?: readonly ManchesterExpressionData[];

	/**
	 * The text the empty editor shows, such as what the value of a placeholder row is expected to be.
	 */
	placeholder?: string;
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
export function ValueTextEditor({ entries, kind, edited, namesOf, starts, inferred = [], placeholder }: ValueTextEditorProps): React.JSX.Element {
	const editing = useValueTextEditor(entries, kind, edited, namesOf, starts, inferred);
	const listId = useId();
	const pickerListId = useId();
	const keyLabels = useKeyLabels();
	const { namespaces } = useFormEditorContext();
	const { completions, handlers } = editing;
	// Text typed into the empty editor of a row of literals of a language or datatype starts such a literal.
	const startsAnnotated = entries.length === 0 && editing.empty && starts?.onStartText ? _startedAnnotationOf(edited.defaultType) : undefined;
	const startedAnnotation = startsAnnotated ? getLiteralAnnotationData(_annotatedLiteral(startsAnnotated), getPrefixedNameIn(namespaces)) : undefined;
	const picker = useLiteralAnnotationPicker({
		current: startsAnnotated ?? 'resource',
		languages: edited.services.languages,
		resourceItemPosition: 'first',
		statement: { subject: edited.editor.subject, predicate: edited.state.draft.predicate },
		onPick: selection => startsAnnotated ? _startLiteral(edited, selection) : _turnIntoLiteral(editing, selection),
		onDone: editing.focusAtCaret
	});

	// Ctrl+. opens and closes the annotation picker, as in a literal.
	useFormEditorCommand(editing.rootRef, editing.turnsIntoLiteral ? (command: FormEditorCommand, target: Element): boolean => {
		if (command !== 'openAnnotationPicker' || target !== editing.rootRef.current) {
			return false;
		}

		picker.toggle();

		return true;
	} : undefined);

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
				data-placeholder={editing.readOnly ? 'Pick a property first' : placeholder}
				data-annotation={startedAnnotation?.text}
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
			{inferred.length > 0 && !editing.inferredFollow && <ValueText className="is-inferred" links={false} values={inferred} />}
			{listed && <ManchesterCompletionList id={listId} items={completions.items} active={completions.active} onActivate={completions.setActive} onPick={editing.pick} />}
			{editing.turnsIntoLiteral && <LiteralAnnotationButton annotation={startedAnnotation ?? RESOURCE_ANNOTATION} variant="is-value-text-annotation" shortcut={keyLabels.of('openAnnotationPicker')} onAct={picker.toggle} />}
			{picker.open && <LiteralAnnotationPicker picker={picker} listId={pickerListId} />}
		</>
	);
}

/**
 * The annotation text typed for a new value is written with, where it is a literal of a language
 * or of a datatype other than plain text.
 * @param defaultType The type a new value starts as.
 * @returns The annotation, or `undefined` for a resource or plain text.
 */
function _startedAnnotationOf(defaultType: DefaultValueType): LiteralAnnotation | undefined {
	const annotation = defaultType.type === 'literal' ? getDefaultAnnotation(defaultType) : {};

	return annotation.language || annotation.datatype ? annotation : undefined;
}

/**
 * An empty literal of an annotation, which names the annotation as a literal field does.
 * @param annotation The annotation, of a language or a datatype.
 * @returns The literal.
 */
function _annotatedLiteral(annotation: LiteralAnnotation): Literal {
	return RdfDataFactory.literal('', annotation.language ?? (annotation.datatype ? RdfDataFactory.namedNode(annotation.datatype) : undefined));
}

/**
 * Start an empty literal with the language or datatype picked for the empty editor, which takes the
 * focus; picking resource leaves the editor as it is.
 * @param edited The row.
 * @param selection What the item picked gives the value.
 */
function _startLiteral(edited: EditedRow, selection: LiteralAnnotationPickerSelection): void {
	if (selection.type === 'literal') {
		edited.focusValue(edited.editor.startLiteral('', selection.annotation, selection.missingPrefix));
	}
}

/**
 * Turn the value at the caret into a literal with the language or datatype picked for it; picking
 * resource keeps it as it is.
 * @param editing The editor.
 * @param selection What the item picked gives the value.
 */
function _turnIntoLiteral(editing: ValueTextEditing, selection: LiteralAnnotationPickerSelection): void {
	if (selection.type === 'literal') {
		void editing.turnIntoLiteral(selection.annotation, selection.missingPrefix);
	}
}
