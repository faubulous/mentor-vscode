/**
 * Messages exchanged between the form editor host and its webview. Every message that carries
 * document data is stamped with the text document version it was built from, so the webview can
 * discard anything it receives out of order. Free of imports from 'vscode'.
 */

import type { EditOperation } from '@src/services/editing/edit-operation';
import type { EditProblem } from '@src/services/editing/edit-problem';
import type { StatementValue } from '@src/services/editing/statement-value';
import type { ExecuteCommandMessage } from '../../webview-messaging';
import type { BlankNode, NamedNode } from '@rdfjs/types';
import type { DocumentPosition, DocumentSnapshot, PredicateRangeData, ResourceCardBodyData, ResourceCardHeaderData, ResourceOptionData, ResourceSource, TermSearch } from './form-editor-model';
import type { ScopeKey } from '@src/utilities/config-scope';
import type { FormEditorCommand } from './form-editor-command';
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
	 * The answer to a {@link FormEditorWebviewMessage} `ReadPastedValues`: the values the text
	 * states, or none where it is no object list.
	 */
	| { id: 'PastedValues'; requestId: number; values?: StatementValue[] }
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
	 * Pin a property of a resource for the types of the resource, for oneself or for everyone, or
	 * unpin it when no scope is given.
	 */
	| { id: 'SetPin'; resource: NamedNode | BlankNode; predicate: NamedNode; scope?: ScopeKey }
	/**
	 * Unpin every property pinned for a resource in a scope that can be written.
	 */
	| { id: 'UnpinAll'; resource: NamedNode | BlankNode }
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
	 * `WorkspaceLanguagesResponse` of the same `requestId`.
	 */
	| { id: 'WorkspaceLanguagesRequest'; requestId: number }
	/**
	 * Ask what values a predicate takes for a resource, as a row for a new statement does once its
	 * predicate is picked; the host answers with a `PredicateRangeResponse` of the same `requestId`.
	 */
	| { id: 'PredicateRangeRequest'; requestId: number; subject: NamedNode | BlankNode; predicate: string }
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
	 * The form took the focus or lost it, which scopes the keys of the commands of the form editor.
	 */
	| { id: 'FocusChanged'; focused: boolean }
	| ExecuteCommandMessage;

/**
 * The union of all form editor messages.
 */
export type FormEditorMessages = FormEditorHostMessage | FormEditorWebviewMessage;
