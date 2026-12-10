/**
 * Properties of the {@link DensitySwitch} component.
 */
export interface DensitySwitchProps {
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
 * The switch between the two views of the collapsed cards of the list: single line, a card a line
 * with its definition cut on the same line, and detailed, its definition under its label. Where the
 * view is wide it is a control of two segments that shows which view is active; where it is narrow,
 * one button that switches to the other view. The chevron of a card never switches the view.
 * @param props The active view and what switches it.
 * @returns The switch.
 */
export function DensitySwitch({ oneLine, onChange }: DensitySwitchProps): React.JSX.Element {
	const toggleLabel = oneLine ? 'Switch to detailed view' : 'Switch to single-line view';

	return (
		<span className="density-switch">
			<span className="density-switch-segments" role="group" aria-label="View">
				<button type="button" className="density-switch-segment" aria-label="Single line" aria-pressed={oneLine} onClick={() => onChange(true)}>
					<SingleLineIcon />
				</button>
				<button type="button" className="density-switch-segment" aria-label="Detailed" aria-pressed={!oneLine} onClick={() => onChange(false)}>
					<DetailedIcon />
				</button>
			</span>
			<button type="button" className="icon-button density-switch-toggle" aria-label={toggleLabel} onClick={() => onChange(!oneLine)}>
				{oneLine ? <DetailedIcon /> : <SingleLineIcon />}
			</button>
		</span>
	);
}

/**
 * The icon of the single-line view: four thin lines set close together.
 * @returns The icon.
 */
function SingleLineIcon(): React.JSX.Element {
	return (
		<svg className="density-switch-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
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
		<svg className="density-switch-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
			<path d="M4 5h16M4 12h16M4 19h16" />
		</svg>
	);
}
