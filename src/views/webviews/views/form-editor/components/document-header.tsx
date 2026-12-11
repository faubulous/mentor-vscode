import { Ref, useRef } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useDocumentMenuGroups } from '../hooks/use-document-menu-groups';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useMenu } from '../hooks/use-menu';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { DocumentHeaderDescription } from './document-header-description';
import { DocumentHeaderIri } from './document-header-iri';
import { DocumentTitleRow } from './document-title-row';
import { LanguagePickerProps } from './language-picker';
import { Menu, MenuItemData } from './menu';
import { ViewDropdownProps } from './view-dropdown';

/**
 * Properties of the {@link DocumentHeader} component.
 */
export interface DocumentHeaderProps {
	/**
	 * The file name of the document, its title when no resource describes it.
	 */
	fileName: string;

	/**
	 * The resource describing the document, such as its ontology, when there is one.
	 */
	documentResource?: ResourceCardHeaderData;

	/**
	 * Supplies the statements of the resource describing the document, which state its version.
	 */
	dataService: IResourceDataService;

	/**
	 * The language picker, where the document writes language tags.
	 */
	languages?: LanguagePickerProps;

	/**
	 * The items of the form its ⋮ menu ends with, such as showing the inferred statements.
	 */
	formMenuItems: readonly MenuItemData[];

	/**
	 * The element of the title row, which the context bar appears for once it has scrolled away.
	 */
	titleRef?: Ref<HTMLDivElement>;

	/**
	 * Whether the document settings are shown in place of the content.
	 */
	settingsOpen: boolean;

	/**
	 * Shows the document settings in place of the content, or the content again.
	 */
	onToggleSettings: () => void;

	/**
	 * Opens the metadata of the document settings with the focus in the title, as a click on the
	 * title does.
	 */
	onEditTitle: () => void;

	/**
	 * Puts the focus into the document settings, as Ctrl+↓ does from a control of the header while
	 * they are shown.
	 * @returns Whether the focus went there.
	 */
	onEnterSettings: () => boolean;

	/**
	 * The view of the content, which the view dropdown shows and changes.
	 */
	density: ViewDropdownProps;
}

/**
 * The head of the form, on the page above the content or the document settings: a summary of the
 * document in three lines that never opens or closes. Its title row, which the running head shows
 * too, holds the icon of the type of the resource describing the document, the title, the label of
 * the resource or else the file name, and its version, with four controls at its end: the view
 * dropdown of the content, the language the form is read in, the button that shows the document
 * settings in place of the content and the ⋮ menu of the form. The description and the IRI of the
 * resource follow. The header is wider than the cards: its text starts on their edge, its icon in
 * the margin before them. What it shows is edited in the metadata of the document settings, and
 * follows at once; a click on the title opens the metadata with the focus in the title. While the
 * settings are shown the header is compact, its title row alone in the size of the running head,
 * as the metadata shows the rest; the view dropdown is hidden then, keeping its place, so the other
 * controls do not move. A right-click on the header offers to
 * reveal the resource in the text editor and to copy its IRI; the ⋮ menu offers the same, and the
 * items of the form after them. Ctrl+↓ from a control goes on to the first stop below: the list of
 * the sections of the settings, or the first card.
 * @param props The document, the resource describing it, the tools of the form and the view shown.
 * @returns The header.
 */
export function DocumentHeader({ fileName, documentResource, dataService, languages, formMenuItems, titleRef, settingsOpen, onToggleSettings, onEditTitle, onEnterSettings, density }: DocumentHeaderProps): React.JSX.Element {
	const headerRef = useRef<HTMLElement>(null);
	const contextMenu = useMenu();
	const subject = documentResource?.subject;
	const resourceGroups = useDocumentMenuGroups(documentResource);

	// The list of the content takes Ctrl+↓ from the header to its first card itself.
	useFormEditorCommand(headerRef, command => command === 'focusNextRow' && settingsOpen && onEnterSettings());

	const offersResource = resourceGroups.some(group => group.length > 0);

	return (
		<header ref={headerRef} className={`document-header${settingsOpen ? ' is-compact' : ''}`} onContextMenu={offersResource ? contextMenu.openOnContextMenu : undefined}>
			<DocumentTitleRow
				fileName={fileName}
				dataService={dataService}
				tools={{ documentResource, languages, formMenuItems, settingsOpen, onToggleSettings, density }}
				compact={settingsOpen}
				titleTooltip="Edit the title"
				onTitleClick={onEditTitle}
				rowRef={titleRef}
			/>
			<Menu control={contextMenu} label="Actions for the document" groups={resourceGroups} />
			{!settingsOpen && documentResource?.description && <DocumentHeaderDescription description={documentResource.description} />}
			{!settingsOpen && subject?.termType === 'NamedNode' && <DocumentHeaderIri iri={subject.value} />}
		</header>
	);
}
