import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ManchesterTokenData } from '../form-editor-model';
import { getManchesterPieces, getPillLabel } from '../state/manchester-expressions';
import { ResourceValue } from './resource-value';

/**
 * Properties of the {@link ManchesterText} component.
 */
export interface ManchesterTextProps {
	/**
	 * The text.
	 */
	text: string;

	/**
	 * The tokens of the text.
	 */
	tokens: readonly ManchesterTokenData[];
}

/**
 * A text in the Manchester syntax that only reads: the names of resources as their pills, which
 * show the tooltips of the resources, and the keywords and literals highlighted, as the field of an
 * edited row shows them.
 * @param props The text and its tokens.
 * @returns The text.
 */
export function ManchesterText({ text, tokens }: ManchesterTextProps): React.JSX.Element {
	return (
		<>
			{getManchesterPieces(text, tokens).map(piece => {
				if (piece.kind === 'pill') {
					const label = getPillLabel(piece.token, text.slice(piece.start, piece.end));

					return <ResourceValue key={piece.start} view={{ term: RdfDataFactory.namedNode(piece.token.iri!), label, iconName: piece.token.iconName, editable: false }} />;
				}

				const { segment } = piece;

				return segment.kind ? <span key={segment.start} className={`manchester-${segment.kind}`}>{segment.text}</span> : segment.text;
			})}
		</>
	);
}
