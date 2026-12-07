import { Ref } from 'react';
import { DocumentHeaderDraft } from '../hooks/use-document-header-draft';
import { useMenu } from '../hooks/use-menu';
import { useFormEditorContext } from '../state/form-editor-context';
import { DocumentHeaderTools, DocumentHeaderToolsProps } from './document-header-tools';
import { Menu, MenuItemData } from './menu';
import { MenuButton } from './menu-button';

/**
 * Properties of the {@link DocumentFileHeader} component.
 */
export interface DocumentFileHeaderProps {
	/**
	 * The file name of the document, its title.
	 */
	fileName: string;

	/**
	 * The draft of the resource describing the document, which the chevron opens.
	 */
	draft: Pick<DocumentHeaderDraft, 'toggle'>;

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
 * form over the file name of the document. Where the document can be written, the chevron starts a
 * new resource describing it, which the card of the header shows from then on.
 * @param props The document, the draft and the tools of the form.
 * @returns The header.
 */
export function DocumentFileHeader({ fileName, draft, tools, formMenuItems, titleRef }: DocumentFileHeaderProps): React.JSX.Element {
	const { readOnly, editing } = useFormEditorContext();
	const menu = useMenu();
	const describable = !readOnly && editing !== undefined;
	const chevronLabel = `Expand ${fileName}`;

	return (
		<div className="resource-card is-document-header is-plain" onContextMenu={menu.openOnContextMenu}>
			<div className="resource-card-title-bar">
				{describable && (
					<button type="button" className="icon-button resource-card-chevron" aria-expanded={false} aria-label={chevronLabel} title={chevronLabel} onClick={draft.toggle}>
						<vscode-icon name="chevron-right" size={16}></vscode-icon>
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
		</div>
	);
}
