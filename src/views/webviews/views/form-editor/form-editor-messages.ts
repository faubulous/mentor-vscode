/**
 * Messages exchanged between the form editor host and its webview. Every message that carries
 * document data is stamped with the text document version it was built from, so the webview can
 * discard anything it receives out of order. Free of imports from 'vscode'.
 */

import type { EditOperation } from '@src/services/editing/edit-operation';
import type { EditProblem } from '@src/services/editing/edit-problem';
import type { StatementValue } from '@src/services/editing/statement-value';
import type { ClassExpressionTextRead } from '@src/services/editing/class-expression-text-reader';
import type { ClassExpressionKind } from '@src/services/vocabulary/predicate-range';
import type { PastedProperty } from '@src/services/editing/statement-text-serializer';
import type { ExecuteCommandMessage } from '../../webview-messaging';
import type { BlankNode, NamedNode } from '@rdfjs/types';
import type { DocumentPosition, DocumentSnapshot, PlaceholderRowData, PredicateRangeData, ResourceCardBodyData, ResourceCardHeaderData, ResourceOptionData, ResourceSource, TermSearch, TermSearchStatement } from './form-editor-model';
import type { DefinitionModifier, FormEditorCommand, FormEditorKeybindings } from './form-editor-command';
import type { LanguageChoice } from './state/language-choice';

/**
 * Messages sent from the extension host to the webview.
 */
export type FormEditorHostMessage =
	/**
	 * The document, rebuilt after it changed.
	 */
	| { id: 'DocumentSnapshot'; snapshot: DocumentSnapshot }
	/**
	 * The answer to a {@link FormEditorWebviewMessage} `ResourceRequest`, built for the snapshot of
	 * `revision` from the source asked: the card bodies of the resources it describes, the card
	 * headers of those the snapshot does not list (blank nodes written inside another resource,
	 * resources of the store), and the resources it does not describe as `missing`.
	 */
	| { id: 'ResourceResponse'; revision: number; cardBodies: ResourceCardBodyData[]; cardHeaders?: ResourceCardHeaderData[]; missing: (NamedNode | BlankNode)[]; source?: ResourceSource }
	/**
	 * An edit of the form was applied, producing the given document version.
	 */
	| { id: 'EditApplied'; editId: string; version: number }
	/**
	 * An edit of the form was not applied.
	 */
	| { id: 'EditRejected'; editId: string; problem: EditProblem; version: number }
	/**
	 * Scroll the card of a resource into view.
	 */
	| { id: 'ScrollToResource'; resource: NamedNode | BlankNode }
	/**
	 * Narrow the list to the cards of what the definition tree lists under a node; `label` names
	 * the node.
	 */
	| { id: 'FilterResources'; label: string; resources: (NamedNode | BlankNode)[] }
	/**
	 * A language was chosen in the language menu, or the values of every language.
	 */
	| { id: 'LanguagePicked'; allLanguages: boolean }
	/**
	 * A resource was renamed: its IRI is now `renamed`.
	 */
	| { id: 'ResourceRenamed'; resource: NamedNode; renamed: NamedNode }
	/**
	 * The answer to a {@link FormEditorWebviewMessage} `TermSearch`: the terms that match, best first.
	 */
	| { id: 'TermSearchResult'; requestId: number; options: ResourceOptionData[] }
	/**
	 * The answer to a {@link FormEditorWebviewMessage} `WorkspaceLanguagesRequest`: the language
	 * tags of the literals of the workspace, the most used first.
	 */
	| { id: 'WorkspaceLanguagesResponse'; requestId: number; languages: string[] }
	/**
	 * The answer to a {@link FormEditorWebviewMessage} `PredicateRangeRequest`: what values the
	 * predicate takes for the resource, where the store tells it.
	 */
	| { id: 'PredicateRangeResponse'; requestId: number; range?: PredicateRangeData }
	/**
	 * The answer to a {@link FormEditorWebviewMessage} `PlaceholderRowsRequest`: the properties the
	 * card of the new resource offers as placeholder rows.
	 */
	| { id: 'PlaceholderRowsResponse'; requestId: number; rows: PlaceholderRowData[] }
	/**
	 * The answer to a {@link FormEditorWebviewMessage} `ReadPastedValues`: the values the text
	 * states, or none where it is no object list.
	 */
	| { id: 'PastedValues'; requestId: number; values?: StatementValue[] }
	/**
	 * The answer to a {@link FormEditorWebviewMessage} `ReadClassExpressions`: the values the text
	 * states where it reads without problems, its tokens, its problems and what may be written at
	 * the caret.
	 */
	| ({ id: 'ClassExpressionsRead'; requestId: number } & ClassExpressionTextRead)
	/**
	 * The keys that run the commands of the form editor, as the user may have bound them anew, and
	 * the modifier a click on a name goes to its definition with, as `editor.multiCursorModifier`
	 * leaves it to Ctrl (⌘ on macOS) or moves it to Alt; sent when the webview is ready and whenever
	 * the user changes their keybindings or that setting.
	 */
	| { id: 'Keybindings'; keybindings: FormEditorKeybindings; definitionModifier: DefinitionModifier }
	/**
	 * The answer to a {@link FormEditorWebviewMessage} `ReadPastedProperties`: the properties the
	 * text states of the first resource it describes, or none where it is no Turtle.
	 */
	| { id: 'PastedProperties'; requestId: number; properties?: PastedProperty[] }
	/**
	 * The answer to a {@link FormEditorWebviewMessage} `ReadClipboard`: the text on the clipboard.
	 */
	| { id: 'ClipboardText'; requestId: number; text: string }
	/**
	 * Run a command of the form editor on what has the focus in the form, as its key or the Command
	 * Palette asked for it.
	 */
	| { id: 'RunCommand'; command: FormEditorCommand };

/**
 * Messages sent from the webview to the extension host.
 */
export type FormEditorWebviewMessage =
	/**
	 * The webview drew for the first time and can receive a snapshot.
	 */
	| { id: 'Ready' }
	/**
	 * A request for the statements about the resources about to be shown, read from the document
	 * unless the store is asked; the host answers with a `ResourceResponse`.
	 */
	| { id: 'ResourceRequest'; resources: (NamedNode | BlankNode)[]; source?: ResourceSource }
	/**
	 * The operations of one user action, to apply as one undo step against `baseVersion`.
	 */
	| { id: 'ApplyEdit'; editId: string; baseVersion: number; operations: EditOperation[] }
	/**
	 * Show a position of the document in a text editor beside the form.
	 */
	| { id: 'RevealInTextEditor'; position: DocumentPosition }
	/**
	 * Show the usages of the resource written at a position of the document in the references view,
	 * from a text editor beside the form.
	 */
	| { id: 'ShowUsages'; position: DocumentPosition }
	/**
	 * Show an offset of the document of `version` in a text editor beside the form, as an anchor of
	 * a term gives it, or the end of the document where no offset is given.
	 */
	| { id: 'RevealOffset'; version: number; offset?: number }
	/**
	 * Read the document in the language chosen in the language menu of the form, as Mentor's
	 * language selection does, or show the values of every language.
	 */
	| { id: 'ChooseLanguage'; choice: LanguageChoice }
	/**
	 * Rename a resource as F2 does: give it another IRI in its namespace, wherever the workspace
	 * writes it.
	 */
	| { id: 'RenameResource'; resource: NamedNode; iri: string }
	/**
	 * Remove a resource with all its statements from the document, once the user confirms it.
	 */
	| { id: 'RemoveResource'; resource: NamedNode | BlankNode }
	/**
	 * Search the terms of a type the workspace knows for typed text, at most `limit` of them, those
	 * that fit the statement they are picked for first, where it is given; the host answers with a
	 * `TermSearchResult` of the same `requestId`.
	 */
	| ({ id: 'TermSearch'; requestId: number } & TermSearch)
	/**
	 * Ask for the languages the workspace tags its literals with; the host answers with a
	 * `WorkspaceLanguagesResponse` of the same `requestId`. A `statement` asks for the languages of
	 * a literal of its predicate, which the schema allows and the document uses with it first.
	 */
	| { id: 'WorkspaceLanguagesRequest'; requestId: number; statement?: TermSearchStatement }
	/**
	 * Ask what values a predicate takes for a resource, as a row for a new statement does once its
	 * predicate is picked; the host answers with a `PredicateRangeResponse` of the same `requestId`.
	 */
	| { id: 'PredicateRangeRequest'; requestId: number; subject: NamedNode | BlankNode; predicate: string }
	/**
	 * Ask which properties the card of a resource created in the form offers as placeholder rows;
	 * the host answers with a `PlaceholderRowsResponse` of the same `requestId`.
	 */
	| { id: 'PlaceholderRowsRequest'; requestId: number; subject: NamedNode | BlankNode }
	/**
	 * Put values on the clipboard, as Copy and Cut in a box of values do: the values the document
	 * writes, by their anchors in `version`, as they are written, and new values as the document
	 * would write them, joined as an object list.
	 */
	| { id: 'CopyValues'; version: number; values: StatementValue[] }
	/**
	 * Read pasted text as values, with the prefixes the document declares; the host answers with a
	 * `PastedValues` of the same `requestId`.
	 */
	| { id: 'ReadPastedValues'; requestId: number; text: string }
	/**
	 * Read the text of the values of a row, separated by commas and typed in the Manchester syntax,
	 * by the names of the document; the host answers with a `ClassExpressionsRead` of the same
	 * `requestId`. `kind` tells whether the row takes class expressions or data ranges, and is left
	 * out for a row of resources that takes names only. `caret` asks what may be written there;
	 * `anchors` name the written values the text edits, which an unchanged value refers to.
	 */
	| { id: 'ReadClassExpressions'; requestId: number; subject: NamedNode | BlankNode; predicate: string; kind?: ClassExpressionKind; text: string; caret?: number; anchors?: number[]; names?: Record<string, string> }
	/**
	 * Put a resource on the clipboard as Turtle, its blocks as the document writes them, as Copy
	 * on a card does; Cut removes the resource from the document then, without asking.
	 */
	| { id: 'CopyResource'; resource: NamedNode | BlankNode; cut: boolean }
	/**
	 * Put the values of a property on the clipboard as one Turtle statement, as Copy on a row does:
	 * the values by their anchors in `version`, as they are written.
	 */
	| { id: 'CopyStatement'; version: number; subject: NamedNode | BlankNode; predicate: string; values: StatementValue[] }
	/**
	 * Read pasted Turtle as the properties of the first resource it describes, with the prefixes the
	 * document declares; the host answers with a `PastedProperties` of the same `requestId`.
	 */
	| { id: 'ReadPastedProperties'; requestId: number; text: string }
	/**
	 * Ask for the text on the clipboard, as Paste in a menu does; the host answers with a
	 * `ClipboardText` of the same `requestId`.
	 */
	| { id: 'ReadClipboard'; requestId: number }
	/**
	 * Write the Turtle on the clipboard into the document as it is, between the resources where a
	 * new resource would go, as Paste between the cards does.
	 */
	| { id: 'PasteResources'; position: Pick<Extract<EditOperation, { op: 'pasteResources' }>, 'before' | 'run'> }
	/**
	 * The form took the focus or lost it, which scopes the keys of the commands of the form editor.
	 */
	| { id: 'FocusChanged'; focused: boolean }
	| ExecuteCommandMessage;

/**
 * The union of all form editor messages.
 */
export type FormEditorMessages = FormEditorHostMessage | FormEditorWebviewMessage;
