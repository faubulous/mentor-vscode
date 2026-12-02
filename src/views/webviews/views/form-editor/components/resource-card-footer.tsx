import { NamedNode } from '@rdfjs/types';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';
import { IriField } from './iri-field';
import { HighlightedText } from './highlighted-text';

/**
 * Properties of the {@link ResourceCardFooter} component.
 */
export interface ResourceCardFooterProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;
}

/**
 * The footer of an expanded card, holding the full IRI of the resource: a field that renames the
 * resource where the document can be written, else text. It stays at the bottom of the view while
 * the card scrolls, so the IRI is in view however long the card is. A blank node shows its
 * identifier, which nothing renames.
 * @param props The resource.
 * @returns The footer.
 */
export function ResourceCardFooter({ cardHeader }: ResourceCardFooterProps): React.JSX.Element {
	const { readOnly, onRenameResource, filterText } = useFormEditorContext();
	const named = cardHeader.subject.termType === 'NamedNode' ? cardHeader.subject : undefined;
	const written = named?.value ?? `_:${cardHeader.subject.value}`;
	const localPart = cardHeader.localPart;
	const renamed = named && !readOnly && localPart !== undefined ? onRenameResource : undefined;

	return (
		<div className="resource-card-footer">
			<span className="resource-card-iri" title={named?.value}>
				{_identifierOf(written, named, localPart, renamed, filterText)}
			</span>
		</div>
	);
}

/**
 * The identifier of the resource as the footer shows it: the field of its IRI where the resource
 * can be renamed, else text.
 * @param written The identifier.
 * @param named The resource, where it has an IRI.
 * @param localPart The local part of the IRI, where it has one.
 * @param renamed Renames the resource, where the card allows it.
 * @param filterText The text of the find of the form, whose matches the text marks.
 * @returns The identifier.
 */
function _identifierOf(written: string, named: NamedNode | undefined, localPart: string | undefined, renamed: ((resource: NamedNode, iri: string) => void) | undefined, filterText: string | undefined): React.JSX.Element {
	if (named && renamed && localPart !== undefined) {
		return <IriField iri={written} namespace={written.slice(0, written.length - localPart.length)} onRename={text => renamed(named, text)} />;
	}

	return <span className="resource-card-iri-text"><HighlightedText text={written} query={filterText} /></span>;
}
