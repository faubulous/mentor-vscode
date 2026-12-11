import { Ref } from 'react';
import { useDocumentVersion } from '../hooks/use-document-version';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { DocumentHeaderTitle } from './document-header-title';
import { DocumentHeaderTools, DocumentHeaderToolsProps } from './document-header-tools';
import { TypeIcon } from './type-icon';

/**
 * Properties of the {@link DocumentTitleRow} component.
 */
export interface DocumentTitleRowProps {
	/**
	 * The file name of the document, its title when no resource describes it.
	 */
	fileName: string;

	/**
	 * Supplies the statements of the resource describing the document, which state its version.
	 */
	dataService: IResourceDataService;

	/**
	 * The controls of the form the row ends with.
	 */
	tools: DocumentHeaderToolsProps;

	/**
	 * Whether the row is compact: in the height and the size of the running head.
	 */
	compact: boolean;

	/**
	 * The tooltip of the title, which tells what a click on it does.
	 */
	titleTooltip: string;

	/**
	 * Called on a click on the title.
	 */
	onTitleClick: () => void;

	/**
	 * The element of the row, which the running head appears for once it has scrolled away.
	 */
	rowRef?: Ref<HTMLDivElement>;
}

/**
 * The title row of the form, which the header of the form starts with and the running head shows
 * once the header has scrolled away, so the two look alike: the icon of the type of the resource
 * describing the document, the title, the label of the resource or else the file name, with its
 * version, and the controls of the form at its end. Compact, its icon and its title are in the
 * size of the running head, the title on the text edge the labels of the cards share.
 * @param props The document, the controls of the form and what a click on the title does.
 * @returns The row.
 */
export function DocumentTitleRow({ fileName, dataService, tools, compact, titleTooltip, onTitleClick, rowRef }: DocumentTitleRowProps): React.JSX.Element {
	const documentResource = tools.documentResource;
	const version = useDocumentVersion(dataService, documentResource?.subject);

	return (
		<div ref={rowRef} className={`document-header-title-row${compact ? ' is-compact' : ''}`} {...getStatusLineAttributes(documentResource?.subject)}>
			{documentResource && <TypeIcon cardHeader={documentResource} iconSize={compact ? 16 : 28} />}
			<DocumentHeaderTitle title={documentResource?.label ?? fileName} unnamed={documentResource !== undefined && !documentResource.hasLabel} version={version} tooltip={titleTooltip} onClick={onTitleClick} />
			<DocumentHeaderTools {...tools} />
		</div>
	);
}
