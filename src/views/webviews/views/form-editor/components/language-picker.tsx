import { useMenu } from '../hooks/use-menu';
import { LanguageChoice } from '../state/language-choice';
import { Menu, MenuItemData } from './menu';

/**
 * Properties of the {@link LanguagePicker} component.
 */
export interface LanguagePickerProps {
	/**
	 * The spelling of each language tag the document writes, by its lower case form.
	 */
	languageTags: Record<string, string>;

	/**
	 * The language the document is read in, in lower case, if one is chosen.
	 */
	activeLanguage?: string;

	/**
	 * Whether the values of every language are shown.
	 */
	allLanguages: boolean;

	/**
	 * Called with the language chosen in the menu, which the host makes the language the document
	 * is read in, as Mentor's language selection does.
	 * @param choice The language, or every language.
	 */
	onChoose: (choice: LanguageChoice) => void;
}

/**
 * The language the form is read in, in the title row of the header of the form: a globe and the
 * name of the language, where the view is wide, or its tag, where it is narrow; All languages, or
 * All, while the values of every language are shown. A click opens a menu
 * of every language and of each the document writes, by its name in its own language with its tag
 * after it, the current one in the accent; choosing one, or Escape, closes the menu and returns the
 * focus to the button.
 * @param props The languages and the choice.
 * @returns The button and its menu.
 */
export function LanguagePicker({ languageTags, activeLanguage, allLanguages, onChoose }: LanguagePickerProps): React.JSX.Element {
	const menu = useMenu();
	const current = allLanguages || !activeLanguage ? undefined : languageTags[activeLanguage] ?? activeLanguage;
	const label = current ? _nameOf(current) : 'All languages';
	const items: MenuItemData[] = [
		{ label: 'All languages', checked: current === undefined, onSelect: () => onChoose({ kind: 'allLanguages' }) },
		...Object.entries(languageTags)
			.sort(([, first], [, second]) => first.localeCompare(second))
			.map(([key, tag]): MenuItemData => ({ label: _nameOf(tag), detail: key, checked: current !== undefined && key === activeLanguage, onSelect: () => onChoose({ kind: 'language', language: key }) }))
	];

	return (
		<span className="language-picker-menu">
			<button
				ref={menu.buttonRef}
				type="button"
				className="language-picker header-control"
				aria-label={`Language: ${label}`}
				aria-haspopup="menu"
				aria-expanded={menu.placement !== undefined}
				title="Choose the language the values are shown in"
				onClick={menu.toggleAtButton}
			>
				<vscode-icon name="globe" size={14}></vscode-icon>
				<span className="language-picker-name">{current ? _nameOf(current) : 'All languages'}</span>
				<span className="language-picker-code">{current ?? 'All'}</span>
			</button>
			<Menu control={menu} label="Languages" groups={[items]} />
		</span>
	);
}

/**
 * The name of a language in that language, as a language menu names it, or its tag where the name
 * is not known.
 * @param tag The language tag, as the document spells it.
 * @returns The name.
 */
function _nameOf(tag: string): string {
	try {
		const name = new Intl.DisplayNames([tag], { type: 'language' }).of(tag);

		return name && name !== tag ? name.charAt(0).toLocaleUpperCase(tag) + name.slice(1) : tag;
	} catch {
		return tag;
	}
}
