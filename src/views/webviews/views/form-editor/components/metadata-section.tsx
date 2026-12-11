import { useMemo } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { DocumentHeaderDraft } from '../hooks/use-document-header-draft';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { useFormEditorContext } from '../state/form-editor-context';
import { ResourceCardDraft } from '../state/resource-card-draft-context';
import { getDraftCardHeader } from '../state/resource-draft';
import { MetadataCard } from './metadata-card';

/**
 * Properties of the {@link MetadataSection} component.
 */
export interface MetadataSectionProps {
	/**
	 * The file name of the document, the title of a draft of the resource describing it.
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
	 * The draft of the resource describing the document, where no resource describes it yet.
	 */
	draft: DocumentHeaderDraft;

	/**
	 * Whether the section is asked to put the focus into the title of the document, the value of
	 * the label of the resource describing it, as a click on the title of the header asks.
	 */
	focusTitle?: boolean;

	/**
	 * Called once the title took the focus.
	 */
	onTitleFocused?: () => void;
}

/**
 * The metadata section of the document settings: the statements of the resource describing the
 * document, such as its ontology, as the rows of an expanded card. Where no resource describes the
 * document, its Add property row starts one: the draft of a new resource, with the focus in its type
 * row, which the document describes at its start once its type is written, and which is given up
 * when the focus leaves it empty. A document that cannot be written and describes no resource says
 * so. Asked to, it puts the focus into the title of the document.
 * @param props The document, the resource describing it and its draft.
 * @returns The section.
 */
export function MetadataSection({ fileName, documentResource, dataService, draft, focusTitle = false, onTitleFocused }: MetadataSectionProps): React.JSX.Element {
	const { readOnly, editing } = useFormEditorContext();
	const { subject, expanded, toggle, close } = draft;
	const draftHeader = useMemo(() => subject && expanded ? getDraftCardHeader(subject, fileName) : undefined, [subject, expanded, fileName]);
	const cardDraft = useMemo<ResourceCardDraft>(() => ({ onGiveUp: close }), [close]);
	const cardHeader = documentResource ?? draftHeader;

	if (cardHeader) {
		return <MetadataCard cardHeader={cardHeader} dataService={dataService} draft={documentResource ? undefined : cardDraft} focusLabel={focusTitle} onFocusTaken={onTitleFocused} />;
	}

	if (readOnly || !editing) {
		return <p className="document-settings-empty">The document describes no ontology.</p>;
	}

	return (
		<div className="resource-card is-expanded is-metadata">
			<div className="add-property-row is-starter">
				<div className="statement-cells">
					<span className="statement-predicate">
						<button type="button" className="metadata-starter" onClick={toggle}>Add property</button>
					</span>
				</div>
			</div>
		</div>
	);
}
