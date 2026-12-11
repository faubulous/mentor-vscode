import { DOCUMENT_SETTINGS_SECTIONS, DocumentSettingsSection } from './document-settings-section';
import { FORM_EDITOR_VIEWS, FormEditorView } from './form-editor-view';

/**
 * The fields of the view state that can change.
 */
export interface ViewStateChanges {
	/**
	 * The document the state belongs to.
	 */
	documentUri?: string;

	/**
	 * The cards opened persistently, by the chevron, as the `termToString` keys of their resources.
	 * Transient opens are not remembered.
	 */
	openCards?: readonly string[];

	/**
	 * Whether the terms of other vocabularies the document only declares are hidden. A
	 * preference, kept across documents.
	 */
	hideExternalDeclarations?: boolean;

	/**
	 * Whether the literal values of every language are shown, rather than those of the language
	 * the document is read in. A preference, kept across documents.
	 */
	allLanguages?: boolean;

	/**
	 * Whether the statements the reasoner infers are hidden. A preference of the view, kept across
	 * documents.
	 */
	hideInferred?: boolean;

	/**
	 * Whether the collapsed cards of the list show one line each: the types, the label, the
	 * description, the usages and the menu. A preference of the view, kept across documents.
	 */
	oneLine?: boolean;

	/**
	 * The view the tabs of the header show, where it is not the content. Kept for the document.
	 */
	view?: FormEditorView;

	/**
	 * The section the document settings show, where it is not the metadata. Kept for the document.
	 */
	section?: DocumentSettingsSection;
}

/**
 * The view state persisted across reloads of the webview. Immutable: a change returns the next
 * state. A stored state written by another version of the editor, or half-way through an
 * upgrade, may lack fields or hold them in another form; reading it never breaks the form. The
 * open cards of the editor before resources were keyed by their terms were stored as `openIds`,
 * which is not read: their keys name no card any more.
 */
export class PersistedViewState {
	/**
	 * The state of a webview opened for the first time.
	 */
	static readonly INITIAL = new PersistedViewState();

	/**
	 * Create a state.
	 * @param openCards The keys of the cards opened persistently.
	 * @param documentUri The document the state belongs to.
	 * @param hideExternalDeclarations Whether external declarations are hidden.
	 * @param allLanguages Whether the values of every language are shown.
	 * @param hideInferred Whether the inferred statements are hidden.
	 * @param oneLine Whether the collapsed cards show one line each.
	 * @param view The view the tabs of the header show, where it is not the content.
	 * @param section The section the document settings show, where it is not the metadata.
	 */
	constructor(
		readonly openCards: readonly string[] = [],
		readonly documentUri?: string,
		readonly hideExternalDeclarations?: boolean,
		readonly allLanguages?: boolean,
		readonly hideInferred?: boolean,
		readonly oneLine?: boolean,
		readonly view?: FormEditorView,
		readonly section?: DocumentSettingsSection
	) { }

	/**
	 * Read a stored view state of any shape.
	 * @param stored What the webview host returned, which may be anything.
	 * @returns The state, with every field the stored one lacks at its initial value.
	 */
	static read(stored: unknown): PersistedViewState {
		if (!stored || typeof stored !== 'object') {
			return PersistedViewState.INITIAL;
		}

		const state = stored as Record<string, unknown>;

		return new PersistedViewState(
			_stringArray(state.openCards) ?? [],
			typeof state.documentUri === 'string' ? state.documentUri : undefined,
			state.hideExternalDeclarations === true ? true : undefined,
			state.allLanguages === true ? true : undefined,
			state.hideInferred === true ? true : undefined,
			state.oneLine === true ? true : undefined,
			_viewOf(state.view),
			_sectionOf(state.section)
		);
	}

	/**
	 * Change some fields.
	 * @param changes The fields and their new values.
	 * @returns The next state.
	 */
	with(changes: ViewStateChanges): PersistedViewState {
		return new PersistedViewState(
			changes.openCards ?? this.openCards,
			'documentUri' in changes ? changes.documentUri : this.documentUri,
			'hideExternalDeclarations' in changes ? changes.hideExternalDeclarations : this.hideExternalDeclarations,
			'allLanguages' in changes ? changes.allLanguages : this.allLanguages,
			'hideInferred' in changes ? changes.hideInferred : this.hideInferred,
			'oneLine' in changes ? changes.oneLine : this.oneLine,
			'view' in changes ? changes.view : this.view,
			'section' in changes ? changes.section : this.section
		);
	}

	/**
	 * The plain form the webview host stores.
	 * @returns The fields.
	 */
	toJSON(): Record<string, unknown> {
		return {
			documentUri: this.documentUri,
			openCards: [...this.openCards],
			hideExternalDeclarations: this.hideExternalDeclarations,
			allLanguages: this.allLanguages,
			hideInferred: this.hideInferred,
			oneLine: this.oneLine,
			view: this.view,
			section: this.section
		};
	}
}

/**
 * Read an array of strings, or nothing when the value is not one.
 * @param value The stored value.
 * @returns The strings, or `undefined`.
 */
function _stringArray(value: unknown): string[] | undefined {
	return Array.isArray(value) && value.every(item => typeof item === 'string') ? value : undefined;
}

/**
 * Read the view the tabs of the header show, where it is one other than the content.
 * @param value The stored value.
 * @returns The view, or `undefined` for the content and for a value that names no view.
 */
function _viewOf(value: unknown): FormEditorView | undefined {
	const view = FORM_EDITOR_VIEWS.find(candidate => candidate === value);

	return view === 'content' ? undefined : view;
}

/**
 * Read the section the document settings show, where it is one other than the metadata.
 * @param value The stored value.
 * @returns The section, or `undefined` for the metadata and for a value that names no section.
 */
function _sectionOf(value: unknown): DocumentSettingsSection | undefined {
	const section = DOCUMENT_SETTINGS_SECTIONS.find(candidate => candidate === value);

	return section === 'metadata' ? undefined : section;
}
