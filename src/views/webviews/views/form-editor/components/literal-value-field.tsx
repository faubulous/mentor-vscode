import { Literal, NamedNode } from '@rdfjs/types';
import { XSD } from '@faubulous/mentor-rdf/ontologies';
import { ResourceListItemData, TermData } from '../form-editor-model';
import { LabelIriRule } from '@src/services/resource/label-iri-rule';
import { LiteralDatatypes } from '@src/utilities/literal-datatypes';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getDatatypeFormat, getDatatypeProblem, getLiteralAnnotationData, getSuggestedAnnotationData, PrefixedNameOf } from './datatype-labels';
import { EditedRow } from './edited-row';
import { LiteralField } from './literal-field';
import { LiteralAnnotationPickerSelection } from './literal-annotation-picker-items';
import { useFormEditorContext } from '../state/form-editor-context';
import { LanguageFilter } from '../state/language-filter';
import { getValueMenuActions } from '../state/value-menu-actions';
import { LiteralMenuActions } from '../hooks/use-literal-menu';
import { useWriteOnTypingRest } from '../hooks/use-write-on-typing-rest';
import { IFormClipboardService } from '../services/form-clipboard-service.interface';

/**
 * What an empty value shows where its datatype has no format: that it takes text.
 */
const TEXT_PLACEHOLDER = 'Text';

/**
 * Properties of the {@link LiteralValueField} component.
 */
export interface LiteralValueFieldProps {
	/**
	 * The view of the value.
	 */
	view: TermData;

	/**
	 * The index of the value among the values of its statement.
	 */
	index: number;

	/**
	 * The row the value belongs to.
	 */
	edited: EditedRow;

	/**
	 * Whether the property of the row takes Markdown, which its text values are edited as.
	 */
	markdown?: boolean;
}

/**
 * A literal value of an edited statement as its field. What is typed is written once typing rests;
 * Ctrl+Enter writes the row and goes on to the field of a new value, as Escape does without
 * writing; Backspace in an empty value removes it. A
 * plain string offers the datatype its text looks like a value of, unless its property takes
 * Markdown, whose text values are edited as formatted text.
 * @param props The value and its row.
 * @returns The field, or nothing for a value that is no literal.
 */
export function LiteralValueField({ view, index, edited, markdown = false }: LiteralValueFieldProps): React.JSX.Element | null {
	const { editor, services } = edited;
	const { languageFilter = LanguageFilter.ALL, clipboard, onRevealOffset, labelPredicates = [], resources = [], onRenameResource } = useFormEditorContext();
	const term = view.term;
	const writeOnRest = useWriteOnTypingRest(() => editor.confirmTyped());

	if (term.termType !== 'Literal') {
		return null;
	}

	const datatype = term.datatype.value;
	const prefixedNameOf: PrefixedNameOf = datatypeTerm => services.resolver.viewOf(datatypeTerm).prefixedName;
	const annotation = getLiteralAnnotationData(term, prefixedNameOf);
	const isMarkdown = markdown && LiteralDatatypes.isText(term);
	// A range that names the datatype of the values is not overridden by a suggestion, nor is Markdown text.
	const suggested = _suggestionOf(term, !isMarkdown && index < editor.state.draft.values.length && edited.defaultType.datatype === undefined);
	const rename = onRenameResource && index < editor.state.draft.values.length ? _renameOf(edited, term, labelPredicates, resources) : undefined;
	const renameResource = rename ? () => onRenameResource?.(rename.resource, rename.iri, true) : undefined;

	return (
		<LiteralField
			index={index}
			text={term.value}
			annotation={annotation}
			current={term.language ? { language: term.language } : { datatype: datatype }}
			placeholder={_placeholderOf(term)}
			problem={term.value !== '' && editor.unfittingLiterals.has(index) ? getDatatypeProblem(annotation?.text ?? 'string', datatype) : undefined}
			suggestion={suggested ? getSuggestedAnnotationData(RdfDataFactory.namedNode(suggested), prefixedNameOf) : undefined}
			numeric={LiteralDatatypes.isNumeric(datatype)}
			languages={services.languages}
			statement={{ subject: editor.subject, predicate: editor.state.draft.predicate }}
			markdown={isMarkdown}
			offersResource={index < editor.state.draft.values.length}
			renameTo={rename?.name}
			onInput={text => {
				_input(edited, index, term.language, text, languageFilter);
				writeOnRest();
			}}
			onFinish={() => {
				editor.confirm();
				edited.focusNewValue();
			}}
			onLeave={edited.focusNewValue}
			onRemove={() => _remove(edited, index)}
			onAnnotationPick={selection => _pickAnnotation(edited, index, selection, renameResource)}
			onAcceptSuggestion={() => suggested && editor.pickLiteralAnnotation(index, { datatype: suggested })}
			menuActions={index < editor.state.draft.values.length ? _menuActionsOf(edited, index, term, getValueMenuActions(view, { version: editor.version, onRevealOffset }).revealInEditor, clipboard) : undefined}
		/>
	);
}

/**
 * The datatype a literal is offered: the one the text of a plain string looks like a value of. A
 * literal with a datatype or a language, the empty field of a language the row lacks, and a value
 * whose datatype a range names are offered none.
 * @param term The literal.
 * @param offered Whether the literal may be offered one: a value of the row, not the field of a
 * missing language, of a predicate whose range names no datatype.
 * @returns The IRI of the datatype, or `undefined`.
 */
function _suggestionOf(term: Literal, offered: boolean): string | undefined {
	return offered && term.language === '' && term.datatype.value === XSD.string ? LiteralDatatypes.suggest(term.value) : undefined;
}

/**
 * The IRI a label offers its resource to be renamed to, as the label rule gives it, unless the
 * document describes a resource under it already.
 * @param edited The row.
 * @param term The literal.
 * @param labelPredicates The label predicates of the form.
 * @param resources The resources of the document.
 * @returns The resource, the IRI and its name as the form writes it, or `undefined` for none.
 */
function _renameOf(edited: EditedRow, term: Literal, labelPredicates: readonly NamedNode[], resources: readonly ResourceListItemData[]): { resource: NamedNode; iri: string; name: string } | undefined {
	const { subject, state } = edited.editor;
	const predicate = state.draft.predicate;
	const resource = predicate && labelPredicates.some(labelPredicate => labelPredicate.value === predicate) ? resources.find(candidate => candidate.subject.equals(subject)) : undefined;
	const iri = resource ? LabelIriRule.offeredIriOf(resource, term.value) : undefined;

	if (!resource || resource.subject.termType !== 'NamedNode' || !iri || resources.some(candidate => candidate.subject.value === iri)) {
		return undefined;
	}

	return { resource: resource.subject, iri, name: LabelIriRule.nameOf(resource, iri) };
}

/**
 * What an empty literal shows: the text a value of its datatype is written as, or that it takes
 * text.
 * @param term The literal.
 * @returns The placeholder.
 */
function _placeholderOf(term: Literal): string {
	return term.language ? TEXT_PLACEHOLDER : getDatatypeFormat(term.datatype.value) ?? TEXT_PLACEHOLDER;
}

/**
 * Take the text typed into a literal field. The empty field of the language a row lacks stands
 * after its values: its first text adds a literal of the language, and emptying that literal
 * removes it again, which gives the empty field back.
 * @param edited The row.
 * @param index The index of the value.
 * @param language The language tag of the literal.
 * @param text The text.
 * @param languageFilter The language shown.
 */
function _input(edited: EditedRow, index: number, language: string, text: string, languageFilter: LanguageFilter): void {
	const values = edited.editor.state.draft.values;

	if (index === values.length) {
		edited.editor.inputMissingLiteral(language, text);
	} else if (text === '' && languageFilter.filledIndex(values) === index) {
		edited.editor.removeValue(index);
	} else {
		edited.editor.inputLiteral(index, text);
	}
}

/**
 * Give a literal the annotation picked for it, make it the resource its text names and go on to the
 * field of a new value, or rename the resource of a label to the IRI the label gives it. The empty
 * field of the language a row lacks is no value yet, and takes no other annotation.
 * @param edited The row.
 * @param index The index of the value.
 * @param selection What the item picked gives the literal.
 * @param renameResource Renames the resource of the label, where the picker offers it.
 */
function _pickAnnotation(edited: EditedRow, index: number, selection: LiteralAnnotationPickerSelection, renameResource: (() => void) | undefined): void {
	if (index >= edited.editor.state.draft.values.length) {
		return;
	}

	if (selection.type === 'rename') {
		renameResource?.();
	} else if (selection.type === 'resource') {
		edited.editor.turnLiteralIntoResource(index);
		edited.focusNewValue();
	} else {
		edited.editor.pickLiteralAnnotation(index, selection.annotation, selection.missingPrefix);
	}
}

/**
 * Remove an empty literal and go on to the field of a new value; the empty field of the language a
 * row lacks is no value, and stays.
 * @param edited The row.
 * @param index The index of the value.
 */
function _remove(edited: EditedRow, index: number): void {
	edited.focusNewValue();

	if (index < edited.editor.state.draft.values.length) {
		edited.editor.removeValue(index);
	}
}

/**
 * The commands of the menu of a literal value that its row takes: Reveal in Editor, Copy, which
 * puts the literal on the clipboard as its field shows it, Cut and Remove, which writes the row.
 * @param edited The row.
 * @param index The index of the value.
 * @param term The literal as its field shows it.
 * @param revealInEditor Reveals the value in the text editor, where the document writes it.
 * @param clipboard Puts values on the clipboard, where the form reaches it.
 * @returns The commands.
 */
function _menuActionsOf(edited: EditedRow, index: number, term: Literal, revealInEditor: (() => void) | undefined, clipboard: IFormClipboardService | undefined): LiteralMenuActions {
	const { editor } = edited;
	const copy = clipboard ? (): void => clipboard.copy([{ kind: 'term', term }], editor.version) : undefined;
	const remove = (): void => {
		edited.focusNewValue();
		editor.removeValue(index);
		editor.confirm();
	};

	return {
		revealInEditor,
		cut: copy ? () => {
			copy();
			remove();
		} : undefined,
		copy,
		remove
	};
}
