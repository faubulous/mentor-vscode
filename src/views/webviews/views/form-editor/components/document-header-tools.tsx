import { LanguagePicker, LanguagePickerProps } from './language-picker';

/**
 * Properties of the {@link DocumentHeaderTools} component.
 */
export interface DocumentHeaderToolsProps {
	/**
	 * The language picker, where the document writes language tags.
	 */
	languages?: LanguagePickerProps;
}

/**
 * The tools of the title bar of the header of the form, before its menu: the language the form is
 * read in, which applies to every view of the form.
 * @param props The languages.
 * @returns The tools.
 */
export function DocumentHeaderTools({ languages }: DocumentHeaderToolsProps): React.JSX.Element {
	return (
		<span className="document-header-tools">
			{languages && <LanguagePicker {...languages} />}
		</span>
	);
}
