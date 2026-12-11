import { Ref } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { owl, rdf } from '@faubulous/mentor-rdf';
import { termToString } from 'rdf-string';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useResourceCard } from '../hooks/use-resource-card';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { DocumentHeaderTitle } from './document-header-title';
import { DocumentHeaderTools, DocumentHeaderToolsProps } from './document-header-tools';
import { MenuItemData } from './menu';
import { PinnedPropertiesList } from './pinned-properties-list';
import { ResourceCardBody } from './resource-card-body';
import { ResourceCardTitleBar } from './resource-card-title-bar';
import { ResourceCardDraft } from '../state/resource-card-draft-context';

/**
 * The properties the header shows by its title, which its pinned fields leave out.
 */
const SHOWN_BY_TITLE: readonly NamedNode[] = [rdf.type, owl.versionInfo];

/**
 * Properties of the {@link DocumentHeaderCard} component.
 */
export interface DocumentHeaderCardProps {
	/**
	 * The resource describing the document, such as its ontology.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * Supplies the statements of the resource.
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
	 * Whether the chevron expands and collapses the header; a read-only document no resource
	 * describes has nothing to expand it into.
	 */
	collapsible?: boolean;

	/**
	 * The tools of the title bar.
	 */
	tools: DocumentHeaderToolsProps;

	/**
	 * The items of the form the menu ends with.
	 */
	formMenuItems: readonly MenuItemData[];

	/**
	 * The element of the title, or of the title bar of the expanded header, which shows no title,
	 * which the context bar appears for once it has scrolled away.
	 */
	titleRef?: Ref<HTMLDivElement>;

	/**
	 * The draft the header shows, where no resource describes the document yet: the type row of a
	 * new resource with the focus, the header staying the card of the resource once it is described.
	 */
	draft?: ResourceCardDraft;
}

/**
 * The header of the form as the card of the resource describing the document, drawn on the page
 * rather than in a frame, with the same title bar, rows and menu as the cards of the list: the title
 * bar with the chevron, the tools of the form and the menu, which ends with the items of the form.
 * Collapsed, the title bar shows the types, followed by the title with the version, and the
 * description and the other pinned fields as text, which open the header at their row. Expanded,
 * the title bar shows the IRI in place of the types, and the rows of the resource follow it.
 * @param props The resource, the state of the header and the tools of the form.
 * @returns The header.
 */
export function DocumentHeaderCard(props: DocumentHeaderCardProps): React.JSX.Element {
	const { cardHeader, dataService, expanded, collapsible = true, tools, formMenuItems, titleRef } = props;
	const { cardRef, cardBody, stale, revealed, draft, cardEvents, toggle, showsStatements, showsPins, pins, nestedCollapse, toggleNested, menu, addProperty, openAt } = useResourceCard(props, { keepsStatements: true });

	return (
		<article ref={cardRef} aria-label={draft ? 'New resource' : undefined} onContextMenu={menu.openOnContextMenu} {...cardEvents} className={`resource-card is-document-header${expanded ? ' is-expanded' : ''}${revealed ? ' is-revealed' : ''}${draft ? ' is-draft' : ''}`} data-resource-id={termToString(cardHeader.subject)}>
			<ResourceCardTitleBar
				cardHeader={cardHeader}
				expanded={expanded}
				nestedCollapsed={nestedCollapse.collapsed}
				onToggle={toggle}
				onToggleNested={toggleNested}
				actions={{ onAddProperty: addProperty }}
				menu={menu}
				name={cardHeader.label}
				tools={<DocumentHeaderTools {...tools} />}
				barRef={expanded ? titleRef : undefined}
				inBlockList={false}
				collapsible={collapsible}
				drafted={draft !== undefined}
				trailingMenuGroups={[formMenuItems]}
			/>
			{!expanded && <DocumentHeaderTitle cardHeader={cardHeader} cardBody={draft ? undefined : cardBody} onOpen={openAt} titleRef={titleRef} />}
			{showsPins && cardBody && <PinnedPropertiesList cardBody={cardBody} pins={pins.pins} excluded={SHOWN_BY_TITLE} layout="page" onOpen={openAt} />}
			{showsStatements && <ResourceCardBody subject={cardHeader.subject} cardBody={cardBody} stale={stale} dataService={dataService} expanded={expanded} pins={pins} nestedCollapse={nestedCollapse} draft={draft} />}
		</article>
	);
}
