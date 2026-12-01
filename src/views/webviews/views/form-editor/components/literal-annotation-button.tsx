import { MouseEvent } from 'react';
import { useClickGuard } from '../hooks/use-click-guard';
import { LiteralAnnotationData } from './datatype-labels';

/**
 * Properties of the {@link LiteralAnnotationButton} component.
 */
export interface LiteralAnnotationButtonProps {
	/**
	 * The annotation the button shows.
	 */
	annotation: LiteralAnnotationData;

	/**
	 * Why the text does not fit the datatype, shown as the tooltip in place of that of the annotation.
	 */
	problem?: string;

	/**
	 * The key that does what pressing the annotation does, which its tooltip names.
	 */
	shortcut?: string;

	/**
	 * The class of an annotation that is not the annotation of a value, such as a suggestion.
	 */
	variant?: string;

	/**
	 * Whether the annotation appeared because of what the user just did, as the type of a new value or a
	 * suggestion: it then ignores the pointer for a moment, so a click meant for the text does not
	 * land on it.
	 */
	guarded?: boolean;

	/**
	 * Called when the annotation is pressed: it opens or closes the annotation picker, or accepts a suggestion.
	 */
	onAct: () => void;
}

/**
 * The annotation after the text of a value: the datatype or language of a literal, the type of a new
 * value, or a suggested datatype. It acts on a click; the press of the mouse is kept from moving
 * the focus, so the focus never leaves the text for the annotation. It is no Tab stop. One that
 * appears because of what the user just did ignores the pointer until it has moved away and a
 * moment has passed, looking the same meanwhile.
 * @param props The annotation and what pressing it does.
 * @returns The button.
 */
export function LiteralAnnotationButton({ annotation, problem, shortcut, variant, guarded = false, onAct }: LiteralAnnotationButtonProps): React.JSX.Element {
	const ignoresPointer = useClickGuard(guarded);
	const tooltip = problem ?? annotation.tooltip;
	const classes = ['literal-field-annotation', ...(variant ? [variant] : []), ...(ignoresPointer ? ['is-guarded'] : [])];

	const handleMouseDown = (event: MouseEvent<HTMLButtonElement>): void => {
		event.preventDefault();
	};

	return (
		<button
			type="button"
			className={classes.join(' ')}
			title={shortcut ? `${tooltip} (${shortcut})` : tooltip}
			aria-label={annotation.accessibleName}
			tabIndex={-1}
			onMouseDown={handleMouseDown}
			onClick={onAct}
		>
			{annotation.text}
		</button>
	);
}
