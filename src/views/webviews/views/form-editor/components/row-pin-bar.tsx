import { MouseEvent } from 'react';
import { ScopeKey } from '@src/utilities/config-scope';
import { MenuControl } from '../hooks/use-menu';

/**
 * Properties of the {@link RowPinBar} component.
 */
export interface RowPinBarProps {
	/**
	 * Who the property of the row is pinned for.
	 */
	scope: ScopeKey;

	/**
	 * The menu of the row, which a click on the bar opens under the handle of the row.
	 */
	control: MenuControl;
}

/**
 * The tooltip of the bar, by the scope of the pin.
 */
const PIN_BAR_TITLES: Readonly<Record<ScopeKey, string>> = {
	user: 'Pinned for you: shown when the card is collapsed',
	workspace: 'Pinned for everyone: shown when the card is collapsed'
};

/**
 * The bar that marks a pinned property, on the inner edge of the card along the whole row, so the
 * bars of pinned rows next to each other join: solid where the property is pinned for everyone,
 * dotted where it is pinned for you. A click opens the menu of the row under its handle; the bar
 * takes no focus, as the handle changes the pin from the keyboard.
 * @param props The pin and the menu of the row.
 * @returns The bar.
 */
export function RowPinBar({ scope, control }: RowPinBarProps): React.JSX.Element {
	// The press leaves the focus where it is, as the row would otherwise take it.
	const handleMouseDown = (event: MouseEvent<HTMLElement>): void => {
		event.preventDefault();
	};

	const handleClick = (event: MouseEvent<HTMLElement>): void => {
		event.stopPropagation();
		control.openAtButton();
	};

	return (
		<span
			className={`row-pin-bar is-${scope}`}
			title={PIN_BAR_TITLES[scope]}
			aria-hidden="true"
			onMouseDown={handleMouseDown}
			onClick={handleClick}
		></span>
	);
}
