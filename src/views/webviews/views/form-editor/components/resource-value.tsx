import { KeyboardEvent, MouseEvent } from 'react';
import { getTermLabel } from '@src/services/resource/term-labels';
import { DEFAULT_ICON } from '@src/utilities/subject-icon';
import { TermData } from '../form-editor-model';
import { getResourceTooltipAttributes } from './resource-tooltip';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { ResourceIcon } from './resource-icon';

/**
 * Properties of the {@link ResourceValue} component.
 */
export interface ResourceValueProps {
	/**
	 * The resource the value stands for.
	 */
	view: TermData;

	/**
	 * Follows the value to the resource; the value is a link when given.
	 */
	onNavigate?: () => void;

	/**
	 * Hands the keys of the value to the row it is a value of; the value takes the focus by the
	 * arrows of its row, not by Tab, when given.
	 */
	onKeyDown?: (event: KeyboardEvent<HTMLSpanElement>) => void;

	/**
	 * Receives the element of the value, for its row to focus.
	 */
	valueRef?: (element: HTMLSpanElement | null) => void;
}

/**
 * A resource value as plain text in the colour of resources, led by the icon of its kind, with its
 * prefixed name and IRI in its tooltip. What the reasoner infers is set in italics, a step dimmer; a
 * term the document knows nothing about has a dashed underline. Where its statement is edited, the
 * value takes the keys of its row, which remove and move it; it has no button of its own.
 * @param props The resource and what the value does.
 * @returns The value.
 */
export function ResourceValue({ view, onNavigate, onKeyDown, valueRef }: ResourceValueProps): React.JSX.Element {
	const label = getTermLabel(view);

	const handleClick = (event: MouseEvent<HTMLSpanElement>): void => {
		event.stopPropagation();
		onNavigate?.();
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLSpanElement>): void => {
		if (event.key === 'Enter') {
			event.preventDefault();
			onNavigate?.();
		}
	};

	return (
		<span
			ref={valueRef}
			className={`resource-value${view.inferred ? ' is-inferred' : ''}${view.iconName ? '' : ' is-new'}`}
			{...getResourceTooltipAttributes(view.term)}
			{...getStatusLineAttributes(view.term)}
			role={onNavigate ? 'link' : undefined}
			tabIndex={onKeyDown ? -1 : onNavigate ? 0 : undefined}
			aria-label={onKeyDown ? label : undefined}
			onClick={onNavigate ? handleClick : undefined}
			onKeyDown={onKeyDown ?? (onNavigate ? handleKeyDown : undefined)}
		>
			<ResourceIcon iconName={view.iconName ?? DEFAULT_ICON} size={10} />
			<span className="resource-value-label">{label}</span>
		</span>
	);
}
