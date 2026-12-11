import { DensitySwitch } from './density-switch';
import { LanguagePicker, LanguagePickerProps } from './language-picker';

/**
 * Properties of the {@link DocumentHeaderTools} component.
 */
export interface DocumentHeaderToolsProps {
	/**
	 * The language picker, where the document writes language tags.
	 */
	languages?: LanguagePickerProps;

	/**
	 * Whether the collapsed cards of the list show one line each.
	 */
	oneLine: boolean;

	/**
	 * Shows the collapsed cards in one line each, or detailed.
	 * @param oneLine Whether they show one line each.
	 */
	onOneLineChange: (oneLine: boolean) => void;
}

/**
 * The tools of the title bar of the header of the form, before its menu: the language the form is
 * read in and the switch between the single-line and the detailed view of the collapsed cards.
 * @param props The languages and the view.
 * @returns The tools.
 */
export function DocumentHeaderTools({ languages, oneLine, onOneLineChange }: DocumentHeaderToolsProps): React.JSX.Element {
	return (
		<span className="document-header-tools">
			{languages && <LanguagePicker {...languages} />}
			<DensitySwitch oneLine={oneLine} onChange={onOneLineChange} />
		</span>
	);
}
