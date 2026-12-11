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

	/**
	 * The tooltip of the title, which tells what a click on it does.
	 */
	tooltip: string;

	/**
	 * Called on a click on the title: in the header it opens the metadata with the focus in the
	 * title, in the running head it scrolls back to the top.
	 */
	onClick: () => void;
}

/**
 * The title of the header of the form, in its title row: larger than the labels of the cards and
 * cut at its end where the row is too narrow, with the version after it as quiet text, which stays
 * whole. Both are a summary, edited in the metadata of the document settings. The title is a button
 * for the pointer, no Tab stop: the controls of the row do what it does from the keyboard.
 * @param props The title, the version and what a click on the title does.
 * @returns The title.
 */
export function DocumentHeaderTitle({ title, unnamed = false, version, tooltip, onClick }: DocumentHeaderTitleProps): React.JSX.Element {
	const { filterText } = useFormEditorContext();

	return (
		<div className="document-header-title">
			<h1 className={`document-header-title-field${unnamed ? ' is-unnamed' : ''}`}>
				<button type="button" className="document-header-title-button" tabIndex={-1} title={tooltip} onClick={onClick}>
					<HighlightedText text={title} query={filterText} />
				</button>
			</h1>
			{version && <span className="document-header-version">{version}</span>}
		</div>
	);
}
