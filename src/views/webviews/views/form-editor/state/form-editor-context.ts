import { createContext, useContext } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { DocumentPosition, NamespaceData, PropertyGroupData, ResourceListItemData } from '../form-editor-model';
import { ITermSearchService } from '../services/term-search-service.interface';
import { IFormClipboardService } from '../services/form-clipboard-service.interface';
import { IClassExpressionService } from '../services/class-expression-service.interface';
import { IEditingController } from './editing-controller.interface';
import { KeyLabels } from './key-labels';
import { LanguageFilter } from './language-filter';
import { NewResourcePosition } from './resource-draft';
import { DefinitionModifier } from '../form-editor-command';

/**
 * Everything the resource components need that is not part of the data itself. Held in a context
 * so the components stay reusable outside the form editor.
 */
export interface FormEditorContextValue {
	/**
	 * Whether nothing can be edited. `true` whenever no {@link editing} controller is provided.
	 */
	readOnly: boolean;

	/**
	 * The means to edit. Absent for data that cannot be written back, such as a query result or
	 * a document with syntax errors, in which case every editing affordance stays hidden.
	 */
	editing?: IEditingController;

	/**
	 * Searches the terms of the workspace the pickers offer, such as the predicates of a new
	 * statement. Absent where only the terms of the document are offered.
	 */
	termSearch?: ITermSearchService;

	/**
	 * Puts the values of the boxes on the clipboard and reads pasted text as values. Absent where
	 * values are neither copied nor pasted as Turtle.
	 */
	clipboard?: IFormClipboardService;

	/**
	 * Reads the text of the rows of class expressions and data ranges, typed in the Manchester
	 * syntax. Absent where they show as nested cards.
	 */
	classExpressions?: IClassExpressionService;

	/**
	 * The namespace declarations of the document.
	 */
	namespaces: NamespaceData[];

	/**
	 * The spelling of each language tag the document writes, by its lower case form, which
	 * language tags are shown in.
	 */
	languageTags: Record<string, string>;

	/**
	 * The labels of the keys of the commands of the form, as VS Code binds them; the default keys
	 * where absent.
	 */
	keyLabels?: KeyLabels;

	/**
	 * Which literal values the rows show: those of the language the document is read in, or all of
	 * them. All when absent.
	 */
	languageFilter?: LanguageFilter;

	/**
	 * Whether the cards show the statements the reasoner infers, after those asserted and in
	 * italics. Shown when absent.
	 */
	showInferred?: boolean;

	/**
	 * Whether the collapsed cards of the list show one line each, with the description of the
	 * resource after its label and not under it.
	 */
	oneLine?: boolean;

	/**
	 * The resources of the document, which the lines complete and label local terms from.
	 */
	resources?: ResourceListItemData[];

	/**
	 * The label predicates Mentor is configured with, most preferred first: the title of a card
	 * shows the most preferred one the resource has.
	 */
	labelPredicates?: readonly NamedNode[];

	/**
	 * The properties whose text values are Markdown, which the form renders formatted and edits as
	 * formatted text.
	 */
	markdownPredicates?: readonly NamedNode[];

	/**
	 * The groups the rows of a card are sorted into, as the settings define them.
	 */
	propertyGroups?: readonly PropertyGroupData[];

	/**
	 * Scroll to a resource, used by nested blank node placeholders.
	 */
	onRevealResource?: (resource: NamedNode | BlankNode) => void;

	/**
	 * Open an IRI the document does not describe outside the editor.
	 */
	onOpenExternal?: (iri: string) => void;

	/**
	 * Go to the definition of a resource, as Go to Definition of the text editor does: its card where
	 * the document describes it, else where the workspace or a vocabulary defines it.
	 */
	onGoToDefinition?: (iri: string) => void;

	/**
	 * The modifier a click on a name in the text of values goes to its definition with.
	 */
	definitionModifier?: DefinitionModifier;

	/**
	 * Rename a resource as F2 does: give it another IRI in its namespace, wherever the workspace
	 * writes it.
	 * @param resource The resource.
	 * @param iri The new IRI.
	 */
	onRenameResource?: (resource: NamedNode, iri: string) => void;

	/**
	 * Show a position of the document in a text editor beside the form.
	 */
	onRevealInTextEditor?: (position: DocumentPosition) => void;

	/**
	 * Show the usages of the resource written at a position of the document, as the usage count
	 * over a definition in the text editor does: from a text editor beside the form, in the
	 * references view.
	 */
	onShowUsages?: (position: DocumentPosition) => void;

	/**
	 * Show an offset of the document in a text editor beside the form, as the anchor of a term
	 * gives it, or the end of the document.
	 * @param version The version of the document the offset is of.
	 * @param offset The offset, or `undefined` for the end of the document.
	 */
	onRevealOffset?: (version: number, offset?: number) => void;

	/**
	 * Remove a resource with all its statements from the document, once the user confirms it.
	 * @param resource The resource.
	 */
	onRemoveResource?: (resource: NamedNode | BlankNode) => void;

	/**
	 * Write the Turtle on the clipboard into the document as it is, where a new resource would go.
	 * @param position Where the text goes among the resources.
	 */
	onPasteResources?: (position: NewResourcePosition) => void;

	/**
	 * The resource last revealed, as from the definition tree, whose entry is marked until the
	 * form is used.
	 */
	revealedResource?: NamedNode | BlankNode;

	/**
	 * The text typed into the filter field, whose matches the entries mark.
	 */
	filterText?: string;
}

const DEFAULT_VALUE: FormEditorContextValue = {
	readOnly: true,
	namespaces: [],
	languageTags: {}
};

/**
 * The context the resource components read the form editor's state from.
 */
export const FormEditorContext = createContext<FormEditorContextValue>(DEFAULT_VALUE);

/**
 * Access the form editor context.
 * @returns The current context value.
 */
export function useFormEditorContext(): FormEditorContextValue {
	return useContext(FormEditorContext);
}

/**
 * Access the labels of the keys of the commands of the form, as VS Code binds them.
 * @returns The labels.
 */
export function useKeyLabels(): KeyLabels {
	return useContext(FormEditorContext).keyLabels ?? KeyLabels.DEFAULT;
}
