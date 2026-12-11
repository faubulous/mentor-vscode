import { useFormEditorContext } from '../state/form-editor-context';
import { HighlightedText } from './highlighted-text';

/**
 * Properties of the {@link DocumentHeaderTitle} component.
 */
export interface DocumentHeaderTitleProps {
	/**
	 * The title: the primary label of the resource describing the document, else the file name.
	 */
	title: string;

	/**
	 * Whether the resource describing the document has no label, so the title is a stand-in.
	 */
	unnamed?: boolean;

	/**
	 * The version of the document, where the resource describing it states one.
	 */
	version?: string;
}

/**
 * The title of the header of the form, in its title row: larger than the labels of the cards and
 * cut at its end where the row is too narrow, with the version after it as quiet text, which stays
 * whole. Both are a summary: they are edited in the metadata of the document settings.
 * @param props The title and the version.
 * @returns The title.
 */
export function DocumentHeaderTitle({ title, unnamed = false, version }: DocumentHeaderTitleProps): React.JSX.Element {
	const { filterText } = useFormEditorContext();

	return (
		<div className="document-header-title">
			<h1 className={`document-header-title-field${unnamed ? ' is-unnamed' : ''}`}>
				<HighlightedText text={title} query={filterText} />
			</h1>
			{version && <span className="document-header-version">{version}</span>}
		</div>
	);
}
