import { Ref, useMemo } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { ResourceCardHeaderData } from '../form-editor-model';
import { DocumentHeaderDraft } from '../hooks/use-document-header-draft';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { ResourceCardDraft } from '../state/resource-card-draft-context';
import { getDraftCardHeader } from '../state/resource-draft';
import { DocumentFileHeader } from './document-file-header';
import { DocumentHeaderCard } from './document-header-card';
import { DocumentHeaderToolsProps } from './document-header-tools';
import { MenuItemData } from './menu';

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
	 * Supplies the statements of the resource describing the document.
	 */
	dataService: IResourceDataService;

	/**
	 * Whether the header is expanded into the rows of the resource.
	 */
	expanded: boolean;

	/**
	 * Expands the header or collapses it again.
	 */
	onToggle: (resource: NamedNode | BlankNode) => void;

	/**
	 * The draft of the resource describing the document, where no resource describes it yet.
	 */
	draft: DocumentHeaderDraft;

	/**
	 * The tools of the title bar.
	 */
	tools: DocumentHeaderToolsProps;

	/**
	 * The items of the form its menu offers, such as showing the inferred statements.
	 */
	formMenuItems: readonly MenuItemData[];

	/**
	 * The element of the title, which the context bar appears for once it has scrolled away.
	 */
	titleRef?: Ref<HTMLDivElement>;
}

/**
 * The head of the form, on the page above the cards: the card of the resource describing the
 * document, such as its ontology, or where no resource describes it, the header of its file, whose
 * chevron starts a new resource describing it. That resource is shown by the card of the header,
 * expanded, with the focus in its type row, from the start: it stays the card once the document
 * describes the resource.
 * @param props The document, the resource describing it and the tools of the form.
 * @returns The header.
 */
export function DocumentHeader({ fileName, documentResource, dataService, expanded, onToggle, draft, tools, formMenuItems, titleRef }: DocumentHeaderProps): React.JSX.Element {
	const { subject, close, toggle } = draft;
	const draftHeader = useMemo(() => subject && getDraftCardHeader(subject, fileName), [subject, fileName]);
	const cardDraft = useMemo<ResourceCardDraft>(() => ({ onGiveUp: close }), [close]);
	const cardHeader = documentResource ?? draftHeader;

	return (
		<header className="document-header">
			{cardHeader
				? <DocumentHeaderCard cardHeader={cardHeader} dataService={dataService} expanded={expanded || !documentResource} onToggle={documentResource ? onToggle : toggle} tools={tools} formMenuItems={formMenuItems} titleRef={titleRef} draft={documentResource ? undefined : cardDraft} />
				: <DocumentFileHeader fileName={fileName} draft={draft} tools={tools} formMenuItems={formMenuItems} titleRef={titleRef} />}
		</header>
	);
}
