import { Ref, useEffect, useState } from 'react';
import { Literal, NamedNode } from '@rdfjs/types';
import { owl } from '@faubulous/mentor-rdf';
import { EditOperation } from '@src/services/editing/edit-operation';
import { StatementValue } from '@src/services/editing/statement-value';
import { getLabelPredicateOf, getTermLabel } from '@src/services/resource/term-labels';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getLocalPartAndQuery } from '@src/utilities/uri';
import { PredicateData, ResourceCardBodyData, ResourceCardHeaderData, TermData } from '../form-editor-model';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { useFormEditorContext } from '../state/form-editor-context';
import { LanguageFilter } from '../state/language-filter';
import { OperationWriter } from '../state/operation-writer';
import { DocumentTitleField } from './document-title-field';
import { HighlightedText } from './highlighted-text';
import { getResourceTooltipAttributes } from './resource-tooltip';

/**
 * Properties of the {@link DocumentHeaderTitle} component.
 */
export interface DocumentHeaderTitleProps {
	/**
	 * The resource the header is the card of.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * The statements of the resource, once they are loaded.
	 */
	cardBody?: ResourceCardBodyData;

	/**
	 * Supplies the version of the document the statements belong to, which a new title is written
	 * against.
	 */
	dataService: IResourceDataService;

	/**
	 * Expands the header and puts the focus on the row of a property, as a click on the version does.
	 * @param predicate The predicate of the property.
	 */
	onOpen: (predicate: NamedNode) => void;

	/**
	 * The element of the title, which the context bar appears for once it has scrolled away.
	 */
	titleRef?: Ref<HTMLDivElement>;
}

/**
 * The label of the header that a new title is written to, where the document can be written.
 */
interface EditedLabel {
	/**
	 * The property of the label, or `undefined` where the resource has no label yet.
	 */
	property?: PredicateData;

	/**
	 * The predicate a new title is written with.
	 */
	predicate: NamedNode;

	/**
	 * The value the title shows, which a new title replaces; `undefined` where there is none.
	 */
	shown?: TermData;
}

/**
 * The title of the header of the form: the primary label of the resource in the size of a page
 * title, with its version after it on the same baseline, as quiet text, where the resource states
 * an `owl:versionInfo`. Where the document can be written, a click on the title edits it in place,
 * in a field that names the property of the label: Enter and leaving the field write the new
 * title, as a new text of the label shown, in its language, Escape gives it up. A click on the
 * version expands the header and puts the focus on its row.
 * @param props The resource, its statements and what opens the row of a property.
 * @returns The title.
 */
export function DocumentHeaderTitle({ cardHeader, cardBody, dataService, onOpen, titleRef }: DocumentHeaderTitleProps): React.JSX.Element {
	const { readOnly, editing, labelPredicates = [], languageFilter = LanguageFilter.ALL, filterText } = useFormEditorContext();
	const [editingTitle, setEditingTitle] = useState(false);
	const [text, setText] = useState(cardHeader.label);
	const edited = !readOnly && editing && cardBody ? _editedLabelOf(cardBody, cardHeader.label, labelPredicates, languageFilter) : undefined;
	const version = cardBody?.predicates.find(property => property.predicate.term.equals(owl.versionInfo))?.values.find(value => languageFilter.shows(value.term));

	// The text follows the title the document writes, as after the title was written.
	useEffect(() => setText(cardHeader.label), [cardHeader.label]);

	const commit = (title: string): void => {
		setEditingTitle(false);

		const operation = edited ? _titleOperationOf(cardHeader, edited, title) : undefined;

		if (operation && editing) {
			setText(title === '' ? cardHeader.label : title);
			editing.requestWrite(new OperationWriter(cardHeader.subject, dataService.version, [operation]));
		}
	};

	return (
		<div className={`document-header-title${editingTitle && edited ? ' is-editing' : ''}`} ref={titleRef}>
			{editingTitle && edited
				? <DocumentTitleField initialText={text} suffix={_suffixOf(edited)} onCommit={commit} onCancel={() => setEditingTitle(false)} />
				: (
					<h1
						className={`document-header-title-field${cardHeader.hasLabel ? '' : ' is-unnamed'}${edited ? ' is-editable' : ''}`}
						title={edited ? 'Edit the title' : undefined}
						onClick={edited ? () => setEditingTitle(true) : undefined}
					>
						<HighlightedText text={text} query={filterText} />
					</h1>
				)}
			{version && (
				<button type="button" className="document-header-version" tabIndex={-1} aria-label={`Version ${version.term.value}: open the property`} {...getResourceTooltipAttributes(owl.versionInfo)} onClick={() => onOpen(owl.versionInfo)}>
					{version.term.value}
				</button>
			)}
		</div>
	);
}

/**
 * The label a new title is written to: the value the title shows, of the first label predicate the
 * resource has, or a new value of the first label predicate where it has none. A title that is no
 * value of the document, or whose property holds values that cannot be kept by their place, is not
 * edited here.
 * @param cardBody The statements of the resource.
 * @param title The title shown.
 * @param labelPredicates The predicates of labels, in order.
 * @param languageFilter Which literals the form shows.
 * @returns The label, or `undefined` where the title cannot be edited here.
 */
function _editedLabelOf(cardBody: ResourceCardBodyData, title: string, labelPredicates: readonly NamedNode[], languageFilter: LanguageFilter): EditedLabel | undefined {
	const predicate = getLabelPredicateOf(cardBody.predicates, labelPredicates) ?? labelPredicates[0];
	const property = predicate ? cardBody.predicates.find(candidate => candidate.predicate.term.equals(predicate)) : undefined;

	if (!predicate) {
		return undefined;
	}

	if (!property) {
		return { predicate };
	}

	const written = property.values.filter(value => !value.inferred);
	const literals = written.filter(value => value.term.termType === 'Literal' && languageFilter.shows(value.term));
	const shown = literals.find(value => value.term.value === title) ?? literals[0];
	const kept = written.every(value => value.anchor !== undefined && value.editable);

	return shown && kept ? { property, predicate, shown } : undefined;
}

/**
 * The operation that writes a new title: the label shown gets the new text, in its language or of
 * its datatype, and the other values of its property stay as they are written; an empty title
 * removes the label shown.
 * @param cardHeader The resource.
 * @param label The label the title is written to.
 * @param title The new title.
 * @returns The operation, or `undefined` where the title does not change.
 */
function _titleOperationOf(cardHeader: ResourceCardHeaderData, label: EditedLabel, title: string): EditOperation | undefined {
	const { property, predicate, shown } = label;

	if (title === (shown?.term.value ?? '')) {
		return undefined;
	}

	const written = property?.values.filter(value => !value.inferred) ?? [];
	const replacement: StatementValue[] = title === '' ? [] : [{ kind: 'term', term: _literalOf(title, shown?.term as Literal | undefined) }];
	const values = written.flatMap((value): StatementValue[] => value === shown ? replacement : [{ kind: 'existing', anchor: value.anchor! }]);

	return { op: 'setValues', subject: cardHeader.subject, predicate: predicate.value, values: shown ? values : [...values, ...replacement] };
}

/**
 * A literal of a new title, in the language of the label it replaces, or of its datatype.
 * @param title The text.
 * @param replaced The label replaced, if there is one.
 * @returns The literal.
 */
function _literalOf(title: string, replaced: Literal | undefined): Literal {
	if (replaced?.language) {
		return RdfDataFactory.literal(title, replaced.language);
	}

	return replaced ? RdfDataFactory.literal(title, replaced.datatype) : RdfDataFactory.literal(title);
}

/**
 * What the field of the title names it by: the property of the label, with the language of the
 * label shown, if it has one.
 * @param label The label the title is written to.
 * @returns The text.
 */
function _suffixOf(label: EditedLabel): string {
	const name = label.property ? getTermLabel(label.property.predicate) : getLocalPartAndQuery(label.predicate.value);
	const language = label.shown?.term.termType === 'Literal' ? label.shown.term.language : '';

	return language ? `${name} @${language}` : name;
}
