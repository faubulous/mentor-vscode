import { ReactNode } from 'react';
import { ResourceIcon } from './resource-icon';

/**
 * Properties of the {@link ContextBar} component.
 */
export interface ContextBarProps {
	/**
	 * Whether the title of the document has scrolled out of view, which shows the bar.
	 */
	visible: boolean;

	/**
	 * The title of the document.
	 */
	title: string;

	/**
	 * The icon of the resource describing the document, when it has one.
	 */
	iconName?: string;

	/**
	 * The controls of the form, as the title row of the header ends with them.
	 */
	tools: ReactNode;

	/**
	 * Called when the title is activated, which scrolls back to the top.
	 */
	onActivate: () => void;
}

/**
 * The running head of the form, shown once the title of the document has scrolled out of view:
 * the document at its start and the controls of the form at its end, as the title row of the
 * header holds them, over a line across the view. The card under it names itself in its sticky
 * title bar. The bar hangs from an anchor of no height, so it overlays the entries instead of
 * moving them as it appears; while hidden, its controls take no focus.
 * @param props The title of the document and the controls of the form.
 * @returns The bar.
 */
export function ContextBar({ visible, title, iconName, tools, onActivate }: ContextBarProps): React.JSX.Element {
	return (
		<div className="context-bar-anchor">
			<div className={`context-bar${visible ? ' is-visible' : ''}`} aria-hidden={visible ? undefined : true}>
				<div className="context-bar-content">
					<button type="button" className="context-bar-title" tabIndex={visible ? 0 : -1} title="Back to the top" onClick={onActivate}>
						{iconName && <ResourceIcon iconName={iconName} size={16} />}
						<span>{title}</span>
					</button>
					{tools}
				</div>
			</div>
		</div>
	);
}
