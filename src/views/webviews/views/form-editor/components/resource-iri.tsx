import { NamedNode } from '@rdfjs/types';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';
import { IriField } from './iri-field';
import { HighlightedText } from './highlighted-text';

/**
 * Properties of the {@link ResourceIri} component.
 */
export interface ResourceIriProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;
}

/**
 * The full IRI of a resource, as the footer of a card and the header of the form show it: a field
 * that renames the resource where the document can be written, else text, with the matches of the
 * find of the form marked. A blank node shows its identifier, which nothing renames.
 * @param props The resource.
 * @returns The IRI.
 */
export function ResourceIri({ cardHeader }: ResourceIriProps): React.JSX.Element {
	const { readOnly, onRenameResource, filterText } = useFormEditorContext();
	const named = cardHeader.subject.termType === 'NamedNode' ? cardHeader.subject : undefined;
	const written = named?.value ?? `_:${cardHeader.subject.value}`;
	const localPart = cardHeader.localPart;
	const renamed = named && !readOnly && localPart !== undefined ? onRenameResource : undefined;

	return (
		<span className="resource-card-iri" title={named?.value}>
			{_identifierOf(written, named, localPart, renamed, filterText)}
		</span>
	);
}

/**
 * The identifier of the resource as it is shown: the field of its IRI where the resource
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

	// The text runs right to left so that a long IRI is cut at its start; the IRI itself is isolated
	// as left to right, so a trailing '#' or '/' stays at its end.
	return <span className="resource-card-iri-text"><bdi dir="ltr"><HighlightedText text={written} query={filterText} /></bdi></span>;
}
