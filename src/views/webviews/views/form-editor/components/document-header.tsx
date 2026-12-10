import { Ref, useMemo, useRef } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useDocumentVersion } from '../hooks/use-document-version';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useMenu } from '../hooks/use-menu';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { ContextMenuTarget } from '../state/context-menu-target';
import { useFormEditorContext, useKeyLabels } from '../state/form-editor-context';
import { DensitySwitch, DensitySwitchProps } from './density-switch';
import { focusSelectedViewTab } from './document-header-focus';
import { DocumentHeaderDescription } from './document-header-description';
import { DocumentHeaderIri } from './document-header-iri';
import { DocumentHeaderTitle } from './document-header-title';
import { LanguagePicker, LanguagePickerProps } from './language-picker';
import { Menu, MenuItemData } from './menu';
import { MenuButton } from './menu-button';
import { TypeTile } from './type-tile';
import { ViewTabs, ViewTabsProps } from './view-tabs';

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
	 * The tabs that end the header: the view they show, what selects a view and what puts the focus
	 * into it.
	 */
	tabs: Omit<ViewTabsProps, 'end'>;

	/**
	 * The switch of the density of the content, which the tabs show at their end while the content
	 * is shown.
	 */
	density: DensitySwitchProps;
}

/**
 * The head of the form, on the page above the view its tabs show: a summary of the document that
 * never opens or closes. Its title row holds the type of the resource describing the document on a
 * tile, the title, the label of the resource or else the file name, and its version, with the
 * language the form is read in and the ⋮ menu of the form at its end; the description, the IRI of
 * the resource and the tabs follow, all starting at the text edge the labels of the cards share.
 * What it shows is edited in the metadata of the document settings, and follows at once. A
 * right-click on it offers to reveal the resource in the text editor and to copy its IRI; the ⋮
 * menu offers the same, and the items of the form after them. Ctrl+↓ goes on to the tabs.
 * @param props The document, the resource describing it, the tools of the form and its tabs.
 * @returns The header.
 */
export function DocumentHeader({ fileName, documentResource, dataService, languages, formMenuItems, titleRef, tabs, density }: DocumentHeaderProps): React.JSX.Element {
	const headerRef = useRef<HTMLElement>(null);
	const keyLabels = useKeyLabels();
	const { onRevealInTextEditor } = useFormEditorContext();
	const formMenu = useMenu();
	const contextMenu = useMenu();
	const subject = documentResource?.subject;
	const version = useDocumentVersion(dataService, subject);
	const position = documentResource?.position;

	const resourceGroups = useMemo(() => {
		const target: ContextMenuTarget = {
			kind: 'header',
			actions: {
				revealInEditor: position && onRevealInTextEditor ? () => onRevealInTextEditor(position) : undefined,
				copyIri: subject?.termType === 'NamedNode' ? () => void navigator.clipboard.writeText(subject.value) : undefined
			}
		};

		return getContextMenuGroups(target, keyLabels);
	}, [position, subject, onRevealInTextEditor, keyLabels]);

	useFormEditorCommand(headerRef, (command, target) => {
		if (command !== 'focusNextRow' || target.closest('.view-tabs')) {
			return false;
		}

		focusSelectedViewTab(headerRef.current);

		return true;
	});

	const offersResource = resourceGroups.some(group => group.length > 0);

	return (
		<header ref={headerRef} className="document-header" onContextMenu={offersResource ? contextMenu.openOnContextMenu : undefined}>
			<div ref={titleRef} className="document-header-title-row" {...getStatusLineAttributes(subject)}>
				{documentResource && <TypeTile cardHeader={documentResource} iconSize={14} />}
				<DocumentHeaderTitle title={documentResource?.label ?? fileName} unnamed={documentResource !== undefined && !documentResource.hasLabel} version={version} />
				<span className="document-header-tools">
					{languages && <LanguagePicker {...languages} />}
					<span className="resource-card-menu">
						<MenuButton control={formMenu} label="More actions" tabbable />
						<Menu control={formMenu} label="Actions for the document" groups={[...resourceGroups, formMenuItems]} />
					</span>
				</span>
				<Menu control={contextMenu} label="Actions for the document" groups={resourceGroups} />
			</div>
			{documentResource?.description && <DocumentHeaderDescription description={documentResource.description} />}
			{subject?.termType === 'NamedNode' && <DocumentHeaderIri iri={subject.value} />}
			<ViewTabs {...tabs} end={tabs.view === 'content' ? <DensitySwitch {...density} /> : undefined} />
		</header>
	);
}
