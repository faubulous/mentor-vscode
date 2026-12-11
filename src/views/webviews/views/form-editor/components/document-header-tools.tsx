import { ResourceCardHeaderData } from '../form-editor-model';
import { useDocumentMenuGroups } from '../hooks/use-document-menu-groups';
import { useMenu } from '../hooks/use-menu';
import { LanguagePicker, LanguagePickerProps } from './language-picker';
import { Menu, MenuItemData } from './menu';
import { MenuButton } from './menu-button';
import { ViewDropdown, ViewDropdownProps } from './view-dropdown';

/**
 * Properties of the {@link DocumentHeaderTools} component.
 */
export interface DocumentHeaderToolsProps {
	/**
	 * The resource describing the document, whose actions the ⋮ menu starts with.
	 */
	documentResource?: ResourceCardHeaderData;

	/**
	 * The language picker, where the document writes language tags.
	 */
	languages?: LanguagePickerProps;

	/**
	 * The items of the form its ⋮ menu ends with, such as showing the inferred statements.
	 */
	formMenuItems: readonly MenuItemData[];

	/**
	 * Whether the document settings are shown in place of the content.
	 */
	settingsOpen: boolean;

	/**
	 * Shows the document settings in place of the content, or the content again.
	 */
	onToggleSettings: () => void;

	/**
	 * The view of the content, which the view dropdown shows and changes.
	 */
	density: ViewDropdownProps;
}

/**
 * The four controls of the form, which the title row of the header ends with and the running head
 * repeats once the header has scrolled away: the view dropdown of the content, the language the
 * form is read in, the button that shows the document settings in place of the content, and the ⋮
 * menu with the actions on the document and the toggles of the form. While the settings are shown
 * the view dropdown is hidden, keeping its place, so the other controls do not move.
 * @param props The document, the tools of the form and the view shown.
 * @returns The controls.
 */
export function DocumentHeaderTools({ documentResource, languages, formMenuItems, settingsOpen, onToggleSettings, density }: DocumentHeaderToolsProps): React.JSX.Element {
	const formMenu = useMenu();
	const resourceGroups = useDocumentMenuGroups(documentResource);

	return (
		<span className="document-header-tools">
			<span className={`view-dropdown-slot${settingsOpen ? ' is-hidden' : ''}`}>
				<ViewDropdown {...density} />
			</span>
			{languages && <LanguagePicker {...languages} />}
			<button type="button" className="settings-button header-control" aria-label="Document settings" title="Document settings" aria-pressed={settingsOpen} onClick={onToggleSettings}>
				<vscode-icon name="settings" size={16}></vscode-icon>
			</button>
			<span className="resource-card-menu">
				<MenuButton control={formMenu} label="More actions" className="icon-button header-control" tabbable />
				<Menu control={formMenu} label="Actions for the document" groups={[...resourceGroups, formMenuItems]} />
			</span>
		</span>
	);
}
