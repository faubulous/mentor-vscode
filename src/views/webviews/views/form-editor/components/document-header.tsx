import { Ref, useRef } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useDocumentMenuGroups } from '../hooks/use-document-menu-groups';
import { useDocumentVersion } from '../hooks/use-document-version';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useMenu } from '../hooks/use-menu';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { DocumentHeaderDescription } from './document-header-description';
import { DocumentHeaderIri } from './document-header-iri';
import { DocumentHeaderTitle } from './document-header-title';
import { DocumentHeaderTools } from './document-header-tools';
import { LanguagePickerProps } from './language-picker';
import { Menu, MenuItemData } from './menu';
import { TypeIcon } from './type-icon';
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
 * document in three lines that never opens or closes. Its title row holds the icon of the type of
 * the resource describing the document, the title, the label of the resource or else the file
 * name, and its version, with four controls at its end: the view dropdown of the content, the
 * language the form is read in, the button that shows the document settings in place of the
 * content and the ⋮ menu of the form. The description and the IRI of the resource follow, starting
 * at the text edge the labels of the cards share. What it shows is edited in the metadata of the
 * document settings, and follows at once. While the settings are shown the view dropdown is hidden,
 * keeping its place, so the other controls do not move. A right-click on the header offers to
 * reveal the resource in the text editor and to copy its IRI; the ⋮ menu offers the same, and the
 * items of the form after them. Ctrl+↓ from a control goes on to the first stop below: the list of
 * the sections of the settings, or the first card.
 * @param props The document, the resource describing it, the tools of the form and the view shown.
 * @returns The header.
 */
export function DocumentHeader({ fileName, documentResource, dataService, languages, formMenuItems, titleRef, settingsOpen, onToggleSettings, onEnterSettings, density }: DocumentHeaderProps): React.JSX.Element {
	const headerRef = useRef<HTMLElement>(null);
	const contextMenu = useMenu();
	const subject = documentResource?.subject;
	const version = useDocumentVersion(dataService, subject);
	const resourceGroups = useDocumentMenuGroups(documentResource);

	// The list of the content takes Ctrl+↓ from the header to its first card itself.
	useFormEditorCommand(headerRef, command => command === 'focusNextRow' && settingsOpen && onEnterSettings());

	const offersResource = resourceGroups.some(group => group.length > 0);

	return (
		<header ref={headerRef} className="document-header" onContextMenu={offersResource ? contextMenu.openOnContextMenu : undefined}>
			<div ref={titleRef} className="document-header-title-row" {...getStatusLineAttributes(subject)}>
				{documentResource && <TypeIcon cardHeader={documentResource} iconSize={28} />}
				<DocumentHeaderTitle title={documentResource?.label ?? fileName} unnamed={documentResource !== undefined && !documentResource.hasLabel} version={version} />
				<DocumentHeaderTools documentResource={documentResource} languages={languages} formMenuItems={formMenuItems} settingsOpen={settingsOpen} onToggleSettings={onToggleSettings} density={density} />
				<Menu control={contextMenu} label="Actions for the document" groups={resourceGroups} />
			</div>
			{documentResource?.description && <DocumentHeaderDescription description={documentResource.description} />}
			{subject?.termType === 'NamedNode' && <DocumentHeaderIri iri={subject.value} />}
		</header>
	);
}
