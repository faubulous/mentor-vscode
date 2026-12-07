import { Literal } from '@rdfjs/types';
import { useFormEditorContext } from '../state/form-editor-context';
import { getLiteralAnnotation, getPrefixedNameIn } from './datatype-labels';
import { getResourceTooltipAttributes } from './resource-tooltip';
import { HighlightedText } from './highlighted-text';
import { MarkdownContent } from './markdown-content';
import { LiteralDatatypes } from '@src/utilities/literal-datatypes';

/**
 * Properties of the {@link LiteralValue} component.
 */
export interface LiteralValueProps {
	/**
	 * The literal.
	 */
	term: Literal;

	/**
	 * Whether the property of the literal takes Markdown, which a text is rendered from.
	 */
	markdown?: boolean;
}

/**
 * A literal as one block of text, wrapping like a paragraph, with its language tag or datatype
 * after it as a small annotation, a datatype by its name and with its IRI in its tooltip. A plain
 * string carries no annotation. Text of a property that takes Markdown is rendered from its
 * Markdown, as a block. The matches of the find of the form are marked.
 * @param props The literal.
 * @returns The text.
 */
export function LiteralValue({ term, markdown = false }: LiteralValueProps): React.JSX.Element {
	const { namespaces, filterText } = useFormEditorContext();
	const annotation = getLiteralAnnotation(term, getPrefixedNameIn(namespaces));

	const rendered = markdown && LiteralDatatypes.isText(term);

	return (
		<span className={`literal-value${rendered ? ' is-markdown' : ''}`}>
			{rendered
				? <div className="literal-text markdown-text"><MarkdownContent text={term.value} highlight={filterText} /></div>
				: <span className="literal-text"><HighlightedText text={term.value} query={filterText} /></span>}
			{annotation && <span className="literal-annotation" {...getResourceTooltipAttributes(term.language ? undefined : term.datatype, 'end')}>{annotation}</span>}
		</span>
	);
}
