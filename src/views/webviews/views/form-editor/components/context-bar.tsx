import { ReactNode } from 'react';

/**
 * Properties of the {@link ContextBar} component.
 */
export interface ContextBarProps {
	/**
	 * Whether the title of the document has scrolled out of view, which shows the bar.
	 */
	visible: boolean;

	/**
	 * What the bar shows: the title row of the form, compact.
	 */
	children: ReactNode;
}

/**
 * The running head of the form, shown once the title of the document has scrolled out of view: the
 * title row of the header, compact, over a line across the view, as the header shows it while the
 * document settings are shown. The card under it names itself in its sticky title bar. The bar
 * hangs from an anchor of no height, so it overlays the entries instead of moving them as it
 * appears; while hidden, its controls take no focus.
 * @param props Whether the bar is shown and what it shows.
 * @returns The bar.
 */
export function ContextBar({ visible, children }: ContextBarProps): React.JSX.Element {
	return (
		<div className="context-bar-anchor">
			<div className={`context-bar${visible ? ' is-visible' : ''}`} aria-hidden={visible ? undefined : true}>
				<div className="context-bar-content">
					{children}
				</div>
			</div>
		</div>
	);
}
