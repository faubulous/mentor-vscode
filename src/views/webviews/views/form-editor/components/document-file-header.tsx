import { Ref, useMemo } from 'react';
import { DocumentHeaderDraft } from '../hooks/use-document-header-draft';
import { useMenu } from '../hooks/use-menu';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { useFormEditorContext } from '../state/form-editor-context';
import { getNewDocumentResourceIri } from '../state/new-resource-iri';
import { DocumentHeaderTools, DocumentHeaderToolsProps } from './document-header-tools';
import { Menu, MenuItemData } from './menu';
import { MenuButton } from './menu-button';
import { NewResourceBody } from './new-resource-body';

/**
 * Properties of the {@link DocumentFileHeader} component.
 */
export interface DocumentFileHeaderProps {
	/**
	 * The file name of the document, its title.
	 */
	fileName: string;

	/**
	 * Supplies the version of the document the new resource is written against.
	 */
	dataService: IResourceDataService;

	/**
	 * The draft of the resource describing the document.
	 */
	draft: DocumentHeaderDraft;

	/**
	 * The tools of the title bar.
	 */
	tools: DocumentHeaderToolsProps;

	/**
	 * The items of the menu of the form, such as showing the inferred statements.
	 */
	formMenuItems: readonly MenuItemData[];

	/**
	 * The element of the title, which the context bar appears for once it has scrolled away.
	 */
	titleRef?: Ref<HTMLDivElement>;
}

/**
 * The header of a document no resource describes: the title bar with the tools and the menu of the
 * form over the file name of the document. Where the document can be written, the chevron expands
 * the header into a new resource, as a new card between the cards is: its IRI, named after the
 * namespace of the document, and its type field with the focus. Once a type is chosen, the
 * resource is described at the start of the document, and where it describes the document, such
 * as an ontology does, its card heads the form, expanded.
 * @param props The document, the draft and the tools of the form.
 * @returns The header.
 */
export function DocumentFileHeader({ fileName, dataService, draft, tools, formMenuItems, titleRef }: DocumentFileHeaderProps): React.JSX.Element {
	const { readOnly, editing, namespaces, resources = [] } = useFormEditorContext();
	const menu = useMenu();
	const describable = !readOnly && editing !== undefined;
	const expanded = describable && draft.expanded;
	const chevronLabel = `${expanded ? 'Collapse' : 'Expand'} ${fileName}`;
	// The IRI stays the one the draft was opened with while the document changes around it.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const subject = useMemo(() => getNewDocumentResourceIri(namespaces, resources), [expanded]);

	return (
		<div className={`resource-card is-document-header is-plain${expanded ? ' is-expanded' : ''}`} onContextMenu={menu.openOnContextMenu}>
			<div className="resource-card-title-bar">
				{describable && (
					<button type="button" className="icon-button resource-card-chevron" aria-expanded={expanded} aria-label={chevronLabel} title={chevronLabel} onClick={draft.toggle}>
						<vscode-icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16}></vscode-icon>
					</button>
				)}
				<span className="resource-card-types" />
				<DocumentHeaderTools {...tools} />
				<span className="resource-card-tools">
					<span className="resource-card-menu">
						<MenuButton control={menu} label="More actions" />
						<Menu control={menu} label="Actions for the form" groups={[formMenuItems]} />
					</span>
				</span>
			</div>
			<div className="document-header-title" ref={titleRef}>
				<h1 className="document-header-title-field">{fileName}</h1>
			</div>
			{expanded && (
				<>
					<div className="document-header-iri">
						<span className="resource-card-iri" title={subject.value}>
							<span className="resource-card-iri-text"><bdi dir="ltr">{subject.value}</bdi></span>
						</span>
					</div>
					<NewResourceBody subject={subject} position={resources[0]?.subject} version={dataService.version} onDone={written => draft.close(written ? subject : undefined)} />
				</>
			)}
		</div>
	);
}
