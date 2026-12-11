import { useMenu } from '../hooks/use-menu';
import { Menu, MenuItemData } from './menu';

/**
 * Properties of the {@link ViewDropdown} component.
 */
export interface ViewDropdownProps {
	/**
	 * Whether the collapsed cards of the list show one line each, rather than their definition under
	 * the label.
	 */
	oneLine: boolean;

	/**
	 * Shows the collapsed cards in one line each, or detailed.
	 * @param oneLine Whether they show one line each.
	 */
	onChange: (oneLine: boolean) => void;
}

/**
 * The quiet dropdown of the view of the content in the title row of the header: the icon and the
 * name of the current view, Single line or Detailed, and a small chevron, without a border. A click,
 * Enter, Space or ↓ opens its menu under it at its right edge, the current view ticked and holding
 * the focus; choosing a view closes the menu, shows the view and returns the focus to the dropdown.
 * In the single-line view the collapsed cards show no definition under their label.
 * @param props The current view and what changes it.
 * @returns The dropdown and its menu.
 */
export function ViewDropdown({ oneLine, onChange }: ViewDropdownProps): React.JSX.Element {
	const menu = useMenu();
	const items: MenuItemData[] = [
		{ label: 'Single line', graphic: <SingleLineIcon />, checked: oneLine, onSelect: () => onChange(true) },
		{ label: 'Detailed', graphic: <DetailedIcon />, checked: !oneLine, onSelect: () => onChange(false) }
	];

	const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
		if (event.key === 'ArrowDown' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
			event.preventDefault();
			menu.openAtButton();
		}
	};

	return (
		<span className="view-dropdown-menu">
			<button
				ref={menu.buttonRef}
				type="button"
				className="view-dropdown header-control"
				aria-label={`View: ${oneLine ? 'Single line' : 'Detailed'}`}
				aria-haspopup="menu"
				aria-expanded={menu.placement !== undefined}
				onClick={menu.toggleAtButton}
				onKeyDown={handleKeyDown}
			>
				{oneLine ? <SingleLineIcon /> : <DetailedIcon />}
				<span className="view-dropdown-name">{oneLine ? 'Single line' : 'Detailed'}</span>
				<vscode-icon name="chevron-down" size={12}></vscode-icon>
			</button>
			<Menu control={menu} label="View" groups={[items]} ticks className="is-compact" />
		</span>
	);
}

/**
 * The icon of the single-line view: four thin lines set close together.
 * @returns The icon.
 */
function SingleLineIcon(): React.JSX.Element {
	return (
		<svg className="view-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
			<path d="M3 4.5h18M3 9.5h18M3 14.5h18M3 19.5h18" />
		</svg>
	);
}

/**
 * The icon of the detailed view: three thick lines with more room between them.
 * @returns The icon.
 */
function DetailedIcon(): React.JSX.Element {
	return (
		<svg className="view-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
			<path d="M4 5h16M4 12h16M4 19h16" />
		</svg>
	);
}
