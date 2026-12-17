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

	/**
	 * Whether the field renames the resource where the document can be written; a resource the
	 * document does not describe yet is not renamed.
	 */
	renamable?: boolean;
}

/**
 * The IRI of a resource, as the title bar of an expanded card shows it: its prefixed name where the
 * document declares a prefix for its namespace, else the full IRI, as a field that renames the
 * resource where the document can be written, which holds the full IRI while it has the focus,
 * else as text, with the matches of the find of the form marked. A blank node shows its
 * identifier, which nothing renames.
 * @param props The resource.
 * @returns The IRI.
 */
export function ResourceIri({ cardHeader, renamable = true }: ResourceIriProps): React.JSX.Element {
	const { readOnly, onRenameResource, filterText } = useFormEditorContext();
	const named = cardHeader.subject.termType === 'NamedNode' ? cardHeader.subject : undefined;
	const written = named?.value ?? `_:${cardHeader.subject.value}`;
	const abbreviation = named ? cardHeader.prefixedName : undefined;
	const localPart = cardHeader.localPart;
	const renamed = named && renamable && !readOnly && localPart !== undefined ? onRenameResource : undefined;

	// A hidden copy of the shown text makes the IRI as wide as its text, which a field cannot measure.
	return (
		<span className="resource-card-iri" title={named?.value} data-text={abbreviation ?? written}>
			{_identifierOf({ written, named, localPart, renamed, filterText, abbreviation })}
		</span>
	);
}

/**
 * The identifier of the resource as it is shown: the field of its IRI where the resource
 * can be renamed, else text.
 * @param parts The identifier, the resource where it has an IRI, the local part of the IRI, what
 * renames the resource where the card allows it, the text of the find of the form, whose matches the
 * text marks, and the prefixed name shown in place of the IRI.
 * @returns The identifier.
 */
function _identifierOf(parts: IdentifierParts): React.JSX.Element {
	const { written, named, localPart, renamed, filterText, abbreviation } = parts;

	if (named && renamed && localPart !== undefined) {
		return <IriField iri={written} namespace={written.slice(0, written.length - localPart.length)} onRename={text => renamed(named, text)} abbreviation={abbreviation} />;
	}

	// The text runs right to left so that a long IRI is cut at its start; the IRI itself is isolated
	// as left to right, so a trailing '#' or '/' stays at its end.
	return <span className="resource-card-iri-text"><bdi dir="ltr"><HighlightedText text={abbreviation ?? written} query={filterText} /></bdi></span>;
}

/**
 * What the identifier of a resource is shown from.
 */
interface IdentifierParts {
	/**
	 * The identifier as it is written.
	 */
	written: string;

	/**
	 * The resource, where it has an IRI.
	 */
	named: NamedNode | undefined;

	/**
	 * The local part of the IRI, where it has one.
	 */
	localPart: string | undefined;

	/**
	 * Renames the resource, where the card allows it.
	 */
	renamed: ((resource: NamedNode, iri: string) => void) | undefined;

	/**
	 * The text of the find of the form, whose matches the text marks.
	 */
	filterText: string | undefined;

	/**
	 * The prefixed name shown in place of the IRI, where the document declares a prefix for its
	 * namespace.
	 */
	abbreviation: string | undefined;
}
