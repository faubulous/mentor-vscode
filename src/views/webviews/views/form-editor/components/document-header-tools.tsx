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
	 * Whether every card of the list is expanded, which Collapse all then collapses.
	 */
	allCardsExpanded: boolean;

	/**
	 * Expands every card of the list, or collapses every one; absent where the list has no card.
	 */
	onToggleAllCards?: () => void;

	/**
	 * Whether the collapsed cards of the list show one line each.
	 */
	oneLine: boolean;

	/**
	 * Switches the collapsed cards between one line each and the cards with their pinned
	 * properties.
	 */
	onToggleOneLine: () => void;
}

/**
 * The tools of the title bar of the header of the form, before its menu: the language the form is
 * read in, the button that switches the collapsed cards of the list between one line each and the
 * cards with their pinned properties, and the button that expands every card of the list below, or
 * collapses every one once they are all expanded. Each button is named after what it does.
 * @param props The languages, the density and the state of the cards.
 * @returns The tools.
 */
export function DocumentHeaderTools({ languages, allCardsExpanded, onToggleAllCards, oneLine, onToggleOneLine }: DocumentHeaderToolsProps): React.JSX.Element {
	const label = allCardsExpanded ? 'Collapse all cards' : 'Expand all cards';
	const densityLabel = oneLine ? 'Show cards' : 'Show one line per resource';

	return (
		<span className="document-header-tools">
			{languages && <LanguagePicker {...languages} />}
			<button type="button" className="icon-button" aria-label={densityLabel} title={densityLabel} onClick={onToggleOneLine}>
				<vscode-icon name={oneLine ? 'window' : 'list-flat'} size={16}></vscode-icon>
			</button>
			{onToggleAllCards && (
				<button type="button" className="icon-button" aria-label={label} title={label} onClick={onToggleAllCards}>
					<vscode-icon name={allCardsExpanded ? 'collapse-all' : 'expand-all'} size={16}></vscode-icon>
				</button>
			)}
		</span>
	);
}
