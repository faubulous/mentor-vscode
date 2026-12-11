/**
 * Properties of the {@link DocumentHeaderIri} component.
 */
export interface DocumentHeaderIriProps {
	/**
	 * The IRI of the resource describing the document.
	 */
	iri: string;
}

/**
 * The IRI of the document in the header, under its description, as a link: in the font of the
 * interface and the colour of the links, on one line, cut with an ellipsis at its end where it does
 * not fit; the tooltip tells it whole.
 * @param props The IRI.
 * @returns The IRI.
 */
export function DocumentHeaderIri({ iri }: DocumentHeaderIriProps): React.JSX.Element {
	return <p className="document-header-iri" title={iri}>{iri}</p>;
}
