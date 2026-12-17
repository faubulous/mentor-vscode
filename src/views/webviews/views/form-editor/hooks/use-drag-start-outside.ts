import { RefObject, useEffect, useState } from 'react';

/**
 * Tell whether an element that is dragged may start a drag where the pointer was last pressed: not
 * where it was pressed on a part of it that holds fields, whose text the pointer selects instead.
 * The pointer is watched on the element itself, so parts drawn into it from elsewhere count too.
 * @param ref Holds the element.
 * @param selector The parts of the element that start no drag.
 * @returns Whether the element may start a drag.
 */
export function useDragStartOutside(ref: RefObject<HTMLElement | null>, selector: string): boolean {
	const [outside, setOutside] = useState(true);

	useEffect(() => {
		const element = ref.current;

		if (!element) {
			return;
		}

		const listener = (event: PointerEvent): void => {
			setOutside(!(event.target instanceof Element && event.target.closest(selector) !== null));
		};

		element.addEventListener('pointerdown', listener, true);

		return () => element.removeEventListener('pointerdown', listener, true);
	}, [ref, selector]);

	return outside;
}
