import { useEffect } from 'react';
import { FocusPlaceData, getFocusPlace, restoreFocusPlace } from '../components/focus-place';

/**
 * Keep the focus in the form when the element holding it goes, as when a row is drawn anew, a card
 * or a nested card is removed, or a new text is written or given up: the focus goes to the nearest
 * row, card or block around the element that is left, instead of dropping to the page, where the
 * keys of the form no longer reach. An element the focus is moved to on purpose keeps it.
 * @param root The form.
 */
export function useFocusKeeper(root: HTMLElement | null): void {
	useEffect(() => {
		if (!root) {
			return;
		}

		let place: FocusPlaceData | undefined;
		let frame: number | undefined;

		const onFocusIn = (event: FocusEvent): void => {
			if (event.target instanceof HTMLElement && root.contains(event.target)) {
				place = getFocusPlace(event.target, root);
			}
		};

		// Focus left on purpose, as by a click beside the fields or into the rest of VS Code, is not
		// brought back when its element goes later on. The browser also lets the focus out of an
		// element being removed while it is still drawn, which is told apart once it is removed.
		const onFocusOut = (event: FocusEvent): void => {
			const left = place;

			queueMicrotask(() => {
				if (place === left && left?.element === event.target && left.element.isConnected) {
					place = undefined;
				}
			});
		};

		// The focus is brought back once the form is drawn, after an element asked to take it has had
		// its turn.
		const restore = (): void => {
			frame = undefined;

			if (place && !place.element.isConnected && _isFocusLost()) {
				restoreFocusPlace(place, root);
			}
		};

		const observer = new MutationObserver(() => {
			if (place && !place.element.isConnected && frame === undefined) {
				frame = requestAnimationFrame(restore);
			}
		});

		root.addEventListener('focusin', onFocusIn);
		root.addEventListener('focusout', onFocusOut);
		observer.observe(root, { childList: true, subtree: true });

		return () => {
			root.removeEventListener('focusin', onFocusIn);
			root.removeEventListener('focusout', onFocusOut);
			observer.disconnect();

			if (frame !== undefined) {
				cancelAnimationFrame(frame);
			}
		};
	}, [root]);
}

/**
 * Whether the focus dropped to the page, as it does when the element holding it goes.
 * @returns Whether no element has the focus.
 */
function _isFocusLost(): boolean {
	return document.activeElement === null || document.activeElement === document.body;
}
