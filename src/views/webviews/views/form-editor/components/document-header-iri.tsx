/**
 * The number of characters at the end of an IRI that stay in view when the IRI is cut.
 */
const KEPT_END_LENGTH = 24;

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
 * The IRI of the document in the header, under its description, in the blue of the links. Where it
 * does not fit, it is cut in the middle with an ellipsis, so its end, which tells it apart, stays
 * in view; the tooltip tells it whole.
 * @param props The IRI.
 * @returns The IRI.
 */
export function DocumentHeaderIri({ iri }: DocumentHeaderIriProps): React.JSX.Element {
	const split = Math.max(0, iri.length - KEPT_END_LENGTH);

	return (
		<p className="document-header-iri" title={iri}>
			<span className="document-header-iri-start">{iri.slice(0, split)}</span>
			<span className="document-header-iri-end">{iri.slice(split)}</span>
		</p>
	);
}
