import { ResourceCardHeaderData } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';
import { ResourceIri } from './resource-iri';

/**
 * The schemes of the IRIs the footer offers to open, which a browser opens.
 */
const OPENED_SCHEMES = /^https?:\/\//i;

/**
 * Properties of the {@link ResourceCardFooter} component.
 */
export interface ResourceCardFooterProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;

	/**
	 * Whether the card shows a resource the document does not describe yet, whose IRI nothing
	 * renames.
	 */
	drafted?: boolean;
}

/**
 * The footer of an expanded card, holding the IRI of the resource on the text edge: a field that
 * renames the resource where the document can be written, else text. Before it, in the column of
 * the icon of the type, a button opens an IRI of the web outside the editor. It stays at the bottom
 * of the view while the card scrolls, so the IRI is in view however long the card is. A blank node
 * shows its identifier, which nothing renames or opens.
 * @param props The resource.
 * @returns The footer.
 */
export function ResourceCardFooter({ cardHeader, drafted = false }: ResourceCardFooterProps): React.JSX.Element {
	const { onOpenExternal } = useFormEditorContext();
	const subject = cardHeader.subject;
	const opened = subject.termType === 'NamedNode' && OPENED_SCHEMES.test(subject.value) && onOpenExternal ? () => onOpenExternal(subject.value) : undefined;

	return (
		<div className="resource-card-footer">
			{opened
				? (
					<button type="button" className="icon-button resource-card-footer-action" tabIndex={-1} aria-label="Open in Browser" title="Open in Browser" onClick={opened}>
						<vscode-icon name="link-external" size={12}></vscode-icon>
					</button>
				)
				: <span className="resource-card-footer-action" aria-hidden="true" />}
			<ResourceIri cardHeader={cardHeader} renamable={!drafted} />
		</div>
	);
}
