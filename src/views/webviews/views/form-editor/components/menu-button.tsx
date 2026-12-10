import { MouseEvent } from 'react';
import { MenuControl } from '../hooks/use-menu';

/**
 * Properties of the {@link MenuButton} component.
 */
export interface MenuButtonProps {
	/**
	 * The menu the button opens.
	 */
	control: MenuControl;

	/**
	 * What the button is called for assistive technology.
	 */
	label: string;

	/**
	 * The class of the button, `icon-button` by default.
	 */
	className?: string;

	/**
	 * Whether the button is a Tab stop, as the ⋮ of the header of the form is.
	 */
	tabbable?: boolean;
}

/**
 * The ⋮ button of a menu: a click opens the menu under it, or closes it again. It is no Tab stop
 * unless asked to be, as Shift+F10 opens the menu from the keyboard, and pressing it leaves the
 * focus where it is, so the field being edited keeps it while the menu is opened and gets it back
 * when it closes.
 * @param props The menu and the name of the button.
 * @returns The button.
 */
export function MenuButton({ control, label, className = 'icon-button', tabbable = false }: MenuButtonProps): React.JSX.Element {
	const handleMouseDown = (event: MouseEvent<HTMLButtonElement>): void => {
		event.preventDefault();
	};

	return (
		<button
			ref={control.buttonRef}
			type="button"
			className={className}
			aria-label={label}
			aria-haspopup="menu"
			aria-expanded={control.placement !== undefined}
			title="More actions"
			tabIndex={tabbable ? 0 : -1}
			onMouseDown={handleMouseDown}
			onClick={control.toggleAtButton}
		>
			<vscode-icon name="kebab-vertical" size={14}></vscode-icon>
		</button>
	);
}
