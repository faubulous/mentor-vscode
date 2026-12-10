import { Ref, useMemo, useRef } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { ResourceCardHeaderData } from '../form-editor-model';
import { DocumentHeaderDraft } from '../hooks/use-document-header-draft';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { ResourceCardDraft } from '../state/resource-card-draft-context';
import { useFormEditorContext } from '../state/form-editor-context';
import { getDraftCardHeader } from '../state/resource-draft';
import { DocumentHeaderCard } from './document-header-card';
import { DocumentHeaderToolsProps } from './document-header-tools';
import { MenuItemData } from './menu';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { DensitySwitch, DensitySwitchProps } from './density-switch';
import { focusSelectedViewTab } from './document-header-focus';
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
 * The head of the form, on the page above the cards: the card of the resource describing the
 * document, such as its ontology. Where no resource describes the document, the card is in the
 * state of a draft, titled by the file name: collapsed, it shows the title bar and the title, and
 * where the document can be written, its chevron expands it into a new resource describing the
 * document, with the focus in its type row. The card stays the card of the resource once the
 * document describes it; collapsing the draft gives the resource up. The tabs end the header, on
 * its bottom rule, and Ctrl+↓ from the end of the card goes on to them.
 * @param props The document, the resource describing it, the tools of the form and its tabs.
 * @returns The header.
 */
export function DocumentHeader({ fileName, documentResource, dataService, expanded, onToggle, draft, tools, formMenuItems, titleRef, tabs, density }: DocumentHeaderProps): React.JSX.Element {
	const headerRef = useRef<HTMLElement>(null);
	const { readOnly, editing } = useFormEditorContext();
	const { subject, close, toggle } = draft;
	const draftHeader = useMemo(() => subject && getDraftCardHeader(subject, fileName), [subject, fileName]);
	const cardDraft = useMemo<ResourceCardDraft>(() => ({ onGiveUp: close }), [close]);
	const cardHeader = documentResource ?? draftHeader;
	const drafted = !documentResource;
	// A document that cannot be written is not described from the header.
	const describable = !readOnly && editing !== undefined;

	useFormEditorCommand(headerRef, (command, target) => {
		if (command !== 'focusNextRow' || target.closest('.view-tabs')) {
			return false;
		}

		focusSelectedViewTab(headerRef.current);

		return true;
	});

	return (
		<header ref={headerRef} className="document-header">
			{cardHeader && (
				<DocumentHeaderCard
					cardHeader={cardHeader}
					dataService={dataService}
					expanded={drafted ? draft.expanded : expanded}
					collapsible={!drafted || describable}
					onToggle={drafted ? (describable ? toggle : _keepCollapsed) : onToggle}
					tools={tools}
					formMenuItems={formMenuItems}
					titleRef={titleRef}
					draft={drafted ? cardDraft : undefined}
				/>
			)}
			<ViewTabs {...tabs} end={tabs.view === 'content' ? <DensitySwitch {...density} /> : undefined} />
		</header>
	);
}

/**
 * The toggle of a header that is not expanded, as that of a read-only document no resource describes.
 */
function _keepCollapsed(): void {
	// The header has nothing to expand into.
}
