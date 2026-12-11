import { DragEvent, FocusEvent, MouseEvent, useState } from 'react';
import { VscodeTextfield } from '@vscode-elements/elements';
import { RowMoves } from './use-row-reorder';

/**
 * What makes the predicate label of a row the handle the row is dragged by.
 */
export interface PredicateDrag {
	/**
	 * Whether the label can be dragged now: it is not being edited.
	 */
	draggable: boolean;

	/**
	 * The class that tells a label that can be dragged, with its leading space, or nothing.
	 */
	className: string;

	/**
	 * Note that the label is being edited, as its field took the focus.
	 */
	onFocus?: (event: FocusEvent<HTMLElement>) => void;

	/**
	 * Note that the label is no longer edited, as the focus left its field.
	 */
	onBlur?: (event: FocusEvent<HTMLElement>) => void;

	/**
	 * Put the caret into the field of the label at the click, for renaming.
	 */
	onClick?: (event: MouseEvent<HTMLElement>) => void;

	/**
	 * Start dragging the row.
	 */
	onDragStart?: (event: DragEvent<HTMLElement>) => void;

	/**
	 * End the drag of the row.
	 */
	onDragEnd?: () => void;
}

/**
 * Make the predicate label of a row the handle the row is dragged by, while the label is not being
 * edited: the pointer drags it rather than selecting its text, and a click that drags nothing puts
 * the caret into the label where it was made. While the label is being edited, the pointer selects
 * text in it.
 * @param moves What moves the row; absent where the row cannot be moved.
 * @returns The handlers of the label.
 */
export function usePredicateDrag(moves: RowMoves | undefined): PredicateDrag {
	const [editing, setEditing] = useState(false);

	if (!moves) {
		return { draggable: false, className: '' };
	}

	return {
		draggable: !editing,
		className: editing ? '' : ' is-draggable',
		onFocus: () => setEditing(true),
		onBlur: event => {
			if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
				setEditing(false);
			}
		},
		onClick: event => {
			const field = editing ? null : event.currentTarget.querySelector<VscodeTextfield>('.input-field');

			if (field && !(event.target instanceof Element && event.target.closest('button'))) {
				event.stopPropagation();
				_focusAt(field, event.clientX);
			}
		},
		onDragStart: moves.onDragStart,
		onDragEnd: moves.onDragEnd
	};
}

/**
 * Give a text field the focus with its caret at a point of its text.
 * @param field The field.
 * @param clientX The point, in the coordinates of the view.
 */
function _focusAt(field: VscodeTextfield, clientX: number): void {
	field.focus();

	const input = field.wrappedElement;

	if (input) {
		const caret = _caretAt(input, clientX);

		input.setSelectionRange(caret, caret);
	}
}

/**
 * The place in the text of an input nearest to a point, by the widths of its characters in its font.
 * @param input The input.
 * @param clientX The point, in the coordinates of the view.
 * @returns The offset of the caret.
 */
function _caretAt(input: HTMLInputElement, clientX: number): number {
	const context = document.createElement('canvas').getContext('2d');
	const style = getComputedStyle(input);

	if (!context) {
		return input.value.length;
	}

	context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;

	const x = clientX - input.getBoundingClientRect().left - parseFloat(style.paddingLeft) - parseFloat(style.borderLeftWidth) + input.scrollLeft;
	let caret = 0;

	for (let offset = 1; offset <= input.value.length; offset++) {
		if (Math.abs(context.measureText(input.value.slice(0, offset)).width - x) < Math.abs(context.measureText(input.value.slice(0, caret)).width - x)) {
			caret = offset;
		}
	}

	return caret;
}
