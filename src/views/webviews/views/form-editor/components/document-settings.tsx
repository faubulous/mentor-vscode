import { KeyboardEvent, ReactNode, useRef } from 'react';
import { FormEditorCommand } from '../form-editor-command';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useViewMemory } from '../hooks/use-view-memory';
import { DOCUMENT_SETTINGS_SECTIONS, DOCUMENT_SETTINGS_SECTION_LABELS, DocumentSettingsSection } from '../state/document-settings-section';
import { focusFirstHeaderControl } from './document-header-focus';
import { focusCardEdge } from './focus-stops';

/**
 * The selected entry of the list of the sections.
 */
const SELECTED_ENTRY_SELECTOR = '.settings-section-entry[aria-selected="true"]';

/**
 * The rows of the namespaces, the row adding a prefix included.
 */
const NAMESPACE_ROW_SELECTOR = '.namespace-list .object-list-item';

/**
 * Properties of the {@link DocumentSettings} component.
 */
export interface DocumentSettingsProps {
	/**
	 * The section shown, where the list of the sections is shown.
	 */
	section: DocumentSettingsSection;

	/**
	 * Shows another section.
	 * @param section The section.
	 */
	onSectionChange: (section: DocumentSettingsSection) => void;

	/**
	 * Returns to the content, as Escape does that no field of the settings takes.
	 */
	onClose: () => void;

	/**
	 * The scroll container of the form, which the sections share.
	 */
	scrollElement: HTMLElement | null;

	/**
	 * What each section shows.
	 */
	sections: Readonly<Record<DocumentSettingsSection, ReactNode>>;
}

/**
 * The identifier of the entry of a section in the list of the sections.
 * @param section The section.
 * @returns The identifier.
 */
function _entryIdOf(section: DocumentSettingsSection): string {
	return `document-settings-entry-${section}`;
}

/**
 * The identifier of the panel of a section.
 * @param section The section.
 * @returns The identifier.
 */
function _sectionIdOf(section: DocumentSettingsSection): string {
	return `document-settings-${section}`;
}

/**
 * The view of the document settings, in two columns as the Settings editor of VS Code: the list of
 * the sections, Metadata and Namespaces, on the left, a line after it, and the selected section
 * under its heading on the right. Each section keeps its own scroll position and focus. Where the
 * view is narrow, the list and its line are not shown, and the sections follow one another, each
 * under its heading. The list is one Tab stop, its selected entry: ↑ and ↓ select the other section
 * at once, Home and End the first and the last; Ctrl+→ and Tab go into the section, Ctrl+↑ back to
 * the controls of the header. From a section, Ctrl+↑ at its first row goes back to the controls of
 * the header, or to the section before where the sections follow one another, Ctrl+↓ at its last
 * row on to the section after, Ctrl+← in the label column to the list, and Ctrl+Alt+↑ and
 * Ctrl+Alt+↓ to the previous and the next section. Escape returns to the content, unless a field
 * takes it, as to give up what it was typing.
 * @param props The section shown, what each section shows and what closes the view.
 * @returns The view.
 */
export function DocumentSettings({ section, onSectionChange, onClose, scrollElement, sections }: DocumentSettingsProps): React.JSX.Element {
	const viewRef = useRef<HTMLDivElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const memory = useViewMemory(section, onSectionChange, scrollElement);

	const select = (next: DocumentSettingsSection): void => {
		memory.select(next);
		listRef.current?.querySelector<HTMLElement>(`#${_entryIdOf(next)}`)?.focus();
	};

	// A section is entered where it had the focus when it was left, else at its first row.
	const enterSection = (target: DocumentSettingsSection): boolean => {
		const element = viewRef.current?.querySelector<HTMLElement>(`#${_sectionIdOf(target)}`);

		return (target === section && memory.focusRemembered()) || (element !== null && element !== undefined && focusSectionEdge(element, 1));
	};

	const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		const next = _sectionForKey(event, section);

		if (next) {
			event.preventDefault();
			event.stopPropagation();
			select(next);
		}
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.key === 'Escape' && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
			event.preventDefault();
			onClose();
		}
	};

	useFormEditorCommand(viewRef, (command, target) => _runCommand(command, target, {
		view: viewRef.current,
		section,
		select: memory.select,
		enterSection
	}));

	return (
		<div ref={viewRef} className="document-settings" onKeyDown={handleKeyDown}>
			<div ref={listRef} className="settings-section-list" role="tablist" aria-orientation="vertical" aria-label="Sections" onKeyDown={handleListKeyDown}>
				{DOCUMENT_SETTINGS_SECTIONS.map(candidate => (
					<button
						key={candidate}
						id={_entryIdOf(candidate)}
						type="button"
						className="settings-section-entry"
						role="tab"
						aria-selected={candidate === section}
						aria-controls={_sectionIdOf(candidate)}
						tabIndex={candidate === section ? 0 : -1}
						onClick={() => select(candidate)}
					>
						{DOCUMENT_SETTINGS_SECTION_LABELS[candidate]}
					</button>
				))}
			</div>
			<div ref={memory.panelRef} className="document-settings-sections">
				{DOCUMENT_SETTINGS_SECTIONS.map(candidate => (
					<section
						key={candidate}
						id={_sectionIdOf(candidate)}
						className={`document-settings-section${candidate === section ? ' is-selected' : ''}`}
						role="tabpanel"
						aria-labelledby={_entryIdOf(candidate)}
					>
						<h2 className="document-settings-heading">{DOCUMENT_SETTINGS_SECTION_LABELS[candidate]}</h2>
						{sections[candidate]}
					</section>
				))}
			</div>
		</div>
	);
}

/**
 * Put the focus into the document settings, as Ctrl+↓ from the header goes into them: on the list of
 * the sections where it is shown, else on the first row of the first section.
 * @param panel The panel that shows the document settings.
 * @returns Whether the focus went there.
 */
export function enterDocumentSettings(panel: Element | null): boolean {
	const entry = panel?.querySelector<HTMLElement>(`.document-settings ${SELECTED_ENTRY_SELECTOR}`);

	if (entry?.checkVisibility()) {
		entry.focus();

		return true;
	}

	const first = panel?.querySelector<HTMLElement>('.document-settings-section');

	return first !== null && first !== undefined && focusSectionEdge(first, 1);
}

/**
 * Put the focus on the first or the last stop of a section: a field of the rows of the metadata, a
 * field of the namespaces, or what starts the metadata of a document no resource describes.
 * @param section The element of the section.
 * @param step `1` for the first stop, `-1` for the last one.
 * @returns Whether a stop took the focus.
 */
export function focusSectionEdge(section: Element, step: 1 | -1): boolean {
	const list = section.querySelector<HTMLElement>('.resource-card.is-metadata > .resource-card-body > .statement-list');

	if (list) {
		return focusCardEdge(list, step);
	}

	const rows = Array.from(section.querySelectorAll(NAMESPACE_ROW_SELECTOR));
	const row = step > 0 ? rows[0] : rows[rows.length - 1];
	const stop = row ? row.querySelector<HTMLElement>('.namespace-cell') : section.querySelector<HTMLElement>('.metadata-starter');

	stop?.focus();

	return stop !== null && stop !== undefined;
}

/**
 * What the document settings act on a command with.
 */
interface SettingsCommandContext {
	/**
	 * The element of the view.
	 */
	view: HTMLElement | null;

	/**
	 * The section shown, where the list of the sections is shown.
	 */
	section: DocumentSettingsSection;

	/**
	 * Shows another section.
	 */
	select: (section: DocumentSettingsSection) => void;

	/**
	 * Puts the focus into a section where it had it, else on its first row.
	 */
	enterSection: (section: DocumentSettingsSection) => boolean;
}

/**
 * Act on a command no row, card or list of the sections took: at the list of the sections, or at
 * the edges of a section.
 * @param command The command.
 * @param target The element with the focus.
 * @param context What the view acts with.
 * @returns Whether the view acted on the command.
 */
function _runCommand(command: FormEditorCommand, target: Element, context: SettingsCommandContext): boolean {
	const { view, section } = context;

	if (target.closest('.settings-section-list')) {
		return _runListCommand(command, context);
	}

	const element = target.closest<HTMLElement>('.document-settings-section');
	const current = DOCUMENT_SETTINGS_SECTIONS.find(candidate => element?.id === _sectionIdOf(candidate));
	const listShown = view?.querySelector('.settings-section-list')?.checkVisibility() === true;

	if (!element || !current) {
		return false;
	}

	switch (command) {
		case 'focusPreviousRow':
		case 'focusNextRow':
			return _leaveSection(view, element, command === 'focusNextRow' ? 1 : -1, listShown);
		case 'focusPreviousCell':
			return listShown && _focusSelectedEntry(view);
		case 'focusPreviousCard':
		case 'focusNextCard':
			return _goToSection(DOCUMENT_SETTINGS_SECTIONS.indexOf(listShown ? section : current) + (command === 'focusNextCard' ? 1 : -1), context, listShown);
		default:
			return false;
	}
}

/**
 * Act on a command run on the list of the sections: Ctrl+↑ goes back to the controls of the header,
 * Ctrl+→ and Ctrl+↓ into the section shown, Ctrl+Alt+↑ and Ctrl+Alt+↓ to the previous and the next section.
 * @param command The command.
 * @param context What the view acts with.
 * @returns Whether the list acted on the command.
 */
function _runListCommand(command: FormEditorCommand, context: SettingsCommandContext): boolean {
	switch (command) {
		case 'focusPreviousRow':
			return focusFirstHeaderControl(context.view?.closest('.form-editor-scroll'));
		case 'focusNextRow':
		case 'focusNextCell':
			return context.enterSection(context.section);
		case 'focusPreviousCard':
		case 'focusNextCard':
			return _goToSection(DOCUMENT_SETTINGS_SECTIONS.indexOf(context.section) + (command === 'focusNextCard' ? 1 : -1), context, true);
		default:
			return false;
	}
}

/**
 * Move the focus past the first or the last row of a section: where the sections follow one
 * another, into the section before or after it; else, and before the first section, back to the
 * controls of the header. Past the last row of the last section the focus stays.
 * @param view The element of the view.
 * @param section The element of the section.
 * @param step `1` past its last row, `-1` past its first.
 * @param listShown Whether the list of the sections is shown, so only one section is.
 * @returns Whether the view took the command.
 */
function _leaveSection(view: HTMLElement | null, section: HTMLElement, step: 1 | -1, listShown: boolean): boolean {
	const sections = Array.from(view?.querySelectorAll<HTMLElement>('.document-settings-section') ?? []);
	const next = listShown ? undefined : sections[sections.indexOf(section) + step];

	if (next) {
		return focusSectionEdge(next, step > 0 ? 1 : -1);
	}

	return step < 0 ? focusFirstHeaderControl(view?.closest('.form-editor-scroll')) : true;
}

/**
 * Go to a section by its place: where the list is shown, select it and put the focus on its first
 * row; where the sections follow one another, put the focus on its first row.
 * @param index The place of the section; one past either end goes nowhere.
 * @param context What the view acts with.
 * @param listShown Whether the list of the sections is shown.
 * @returns `true`: the view takes the command either way.
 */
function _goToSection(index: number, context: SettingsCommandContext, listShown: boolean): boolean {
	const next = DOCUMENT_SETTINGS_SECTIONS[index];

	if (!next) {
		return true;
	}

	if (listShown) {
		context.select(next);
		// The section is drawn as the selected one before the focus goes into it.
		requestAnimationFrame(() => context.enterSection(next));
	} else {
		const element = context.view?.querySelector<HTMLElement>(`#${_sectionIdOf(next)}`);

		if (element) {
			focusSectionEdge(element, 1);
		}
	}

	return true;
}

/**
 * Put the focus on the selected entry of the list of the sections.
 * @param view The element of the view.
 * @returns Whether the entry took the focus.
 */
function _focusSelectedEntry(view: HTMLElement | null): boolean {
	const entry = view?.querySelector<HTMLElement>(SELECTED_ENTRY_SELECTOR);

	entry?.focus();

	return entry !== null && entry !== undefined;
}

/**
 * The section a key on the list of the sections selects: the one before by ↑, the one after by ↓,
 * the first by Home and the last by End.
 * @param event The key event.
 * @param section The section selected.
 * @returns The section, or `undefined` for a key that selects none.
 */
function _sectionForKey(event: KeyboardEvent, section: DocumentSettingsSection): DocumentSettingsSection | undefined {
	if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
		return undefined;
	}

	const index = DOCUMENT_SETTINGS_SECTIONS.indexOf(section);
	const last = DOCUMENT_SETTINGS_SECTIONS.length - 1;

	switch (event.key) {
		case 'ArrowUp':
			return DOCUMENT_SETTINGS_SECTIONS[Math.max(0, index - 1)];
		case 'ArrowDown':
			return DOCUMENT_SETTINGS_SECTIONS[Math.min(last, index + 1)];
		case 'Home':
			return DOCUMENT_SETTINGS_SECTIONS[0];
		case 'End':
			return DOCUMENT_SETTINGS_SECTIONS[last];
		default:
			return undefined;
	}
}
