import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { focusFirstNamespace } from '../components/namespace-list';
import { FormEditorView } from '../state/form-editor-view';

/**
 * What the tabs of the header do with the views they show.
 */
export interface ViewTabsControl {
	/**
	 * Takes the panel the views are shown in.
	 */
	panelRef: (element: HTMLDivElement | null) => void;

	/**
	 * Select the tab of a view, keeping the scroll position of the view it leaves.
	 * @param view The view.
	 */
	select: (view: FormEditorView) => void;

	/**
	 * Put the focus into the view shown, as Ctrl+↓ does from a tab: where it was when the view was
	 * left, else on the first cell of the namespaces.
	 * @returns Whether the focus went there; where it did not, the list of the content takes the
	 * command.
	 */
	enterView: () => boolean;
}

/**
 * Keep the views of the tabs of the header apart: each keeps its own scroll position, restored when
 * its tab is selected again, and its own focus, which Ctrl+↓ from the tabs returns to.
 * @param view The view shown.
 * @param onViewChange Shows another view.
 * @param scrollElement The scroll container the views share.
 * @returns What the tabs do.
 */
export function useViewTabs(view: FormEditorView, onViewChange: (view: FormEditorView) => void, scrollElement: HTMLElement | null): ViewTabsControl {
	const [panel, setPanel] = useState<HTMLDivElement | null>(null);
	const scrollPositions = useRef<Partial<Record<FormEditorView, number>>>({});
	const focused = useRef<Partial<Record<FormEditorView, HTMLElement>>>({});
	const viewRef = useRef(view);
	const switched = useRef(false);

	viewRef.current = view;

	const select = useCallback((next: FormEditorView): void => {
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

	const enterView = useCallback((): boolean => {
		const element = focused.current[viewRef.current];

		if (element?.isConnected && panel?.contains(element)) {
			element.focus();

			return true;
		}

		return viewRef.current === 'namespaces' && focusFirstNamespace(panel);
	}, [panel]);

	return { panelRef: setPanel, select, enterView };
}
