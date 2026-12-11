import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * What a set of views shown one at a time in a shared scroll container remembers of each.
 */
export interface ViewMemory<T extends string> {
	/**
	 * Takes the element the views are shown in, whose focus is remembered.
	 */
	panelRef: (element: HTMLElement | null) => void;

	/**
	 * Show another view, keeping the scroll position of the view it leaves.
	 * @param view The view.
	 */
	select: (view: T) => void;

	/**
	 * Put the focus back where it was in the view shown, when the view was left.
	 * @returns Whether the focus went there; it does not where the view never had it, or where
	 * what had it is gone or hidden now.
	 */
	focusRemembered: () => boolean;
}

/**
 * Keep views shown one at a time apart: each keeps its own scroll position, restored when it is
 * shown again, and its own focus, which it can be entered at again. The content and the document
 * settings are kept apart so, and the sections of the document settings too.
 * @param view The view shown.
 * @param onViewChange Shows another view.
 * @param scrollElement The scroll container the views share.
 * @returns What the views are shown with.
 */
export function useViewMemory<T extends string>(view: T, onViewChange: (view: T) => void, scrollElement: HTMLElement | null): ViewMemory<T> {
	const [panel, setPanel] = useState<HTMLElement | null>(null);
	const scrollPositions = useRef<Partial<Record<T, number>>>({});
	const focused = useRef<Partial<Record<T, HTMLElement>>>({});
	const viewRef = useRef(view);
	const switched = useRef(false);

	viewRef.current = view;

	const select = useCallback((next: T): void => {
		if (next === viewRef.current) {
			return;
		}

		if (scrollElement) {
			scrollPositions.current[viewRef.current] = scrollElement.scrollTop;
		}

		switched.current = true;
		onViewChange(next);
	}, [onViewChange, scrollElement]);

	// A view shown again returns to where it was scrolled, one shown the first time to the top.
	useLayoutEffect(() => {
		if (switched.current && scrollElement) {
			switched.current = false;
			scrollElement.scrollTop = scrollPositions.current[view] ?? 0;
		}
	}, [view, scrollElement]);

	useEffect(() => {
		if (!panel) {
			return;
		}

		const remember = (event: FocusEvent): void => {
			if (event.target instanceof HTMLElement) {
				focused.current[viewRef.current] = event.target;
			}
		};

		panel.addEventListener('focusin', remember);

		return () => panel.removeEventListener('focusin', remember);
	}, [panel]);

	const focusRemembered = useCallback((): boolean => {
		const element = focused.current[viewRef.current];

		if (!element?.isConnected || !panel?.contains(element) || !element.checkVisibility()) {
			return false;
		}

		element.focus();

		return true;
	}, [panel]);

	return { panelRef: setPanel, select, focusRemembered };
}
