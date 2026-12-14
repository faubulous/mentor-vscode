import { Ref } from 'react';

/**
 * Properties of the {@link CardExpander} component.
 */
export interface CardExpanderProps {
	/**
	 * Whether the card is expanded.
	 */
	expanded: boolean;

	/**
	 * Expands the card or collapses it again.
	 */
	onToggle: () => void;

	/**
	 * The class that tells the expander of a card of the list from that of a nested card.
	 */
	className: string;

	/**
	 * Whether the expander is a Tab stop.
	 */
	tabbable: boolean;

	/**
	 * Takes the element of the button, which the menu of the card opens under.
	 */
	buttonRef?: Ref<HTMLButtonElement>;
}

/**
 * The expander at the end of the title bar of a card, the same on every level: a chevron that
 * points down while the card is collapsed and up while it is expanded. It is the element of the
 * card that takes the focus.
 * @param props The state of the card and what the button does.
 * @returns The button.
 */
export function CardExpander({ expanded, onToggle, className, tabbable, buttonRef }: CardExpanderProps): React.JSX.Element {
	const label = expanded ? 'Collapse' : 'Expand';

	return (
		<button ref={buttonRef} type="button" className={`icon-button card-expander ${className}`} tabIndex={tabbable ? 0 : -1} aria-expanded={expanded} aria-label={label} title={label} onClick={onToggle}>
			<vscode-icon name={expanded ? 'chevron-up' : 'chevron-down'} size={16}></vscode-icon>
		</button>
	);
}
