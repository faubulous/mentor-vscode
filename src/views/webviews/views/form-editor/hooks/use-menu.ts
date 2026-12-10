import { MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * The elements that keep the menu of the browser on a right-click: text fields, comboboxes and
 * editable text, where copy and paste are offered.
 */
const TEXT_FIELD_SELECTOR = 'vscode-textfield, vscode-textarea, vscode-single-select, input, textarea, [contenteditable="true"]';

/**
 * Where an open menu stands: under its ⋮ button, or at the point a right-click was made.
 */
export type MenuPlacement = { kind: 'button' } | { kind: 'point'; x: number; y: number };

/**
 * A ⋮ menu: whether and where it is open, and what opens and closes it.
 */
export interface MenuControl {
	/**
	 * Where the menu stands while it is open, `undefined` while it is closed.
	 */
	placement?: MenuPlacement;

	/**
	 * Holds the ⋮ button the menu hangs from.
	 */
	buttonRef: React.MutableRefObject<HTMLButtonElement | null>;

	/**
	 * Open the menu under its button, as Shift+F10 does; an open menu stays open.
	 */
	openAtButton: () => void;

	/**
	 * Open the menu at a point of the view, its top left corner there.
	 * @param x The distance of the point from the left of the view.
	 * @param y The distance of the point from the top of the view.
	 */
	openAtPoint: (x: number, y: number) => void;

	/**
	 * Open the menu under an element, at its start, as Shift+F10 does where the menu has no button.
	 * @param element The element.
	 */
	openBelow: (element: Element) => void;

	/**
	 * Open the menu under its button, or close it, as a click on the button does.
	 */
	toggleAtButton: () => void;

	/**
	 * Open the menu on a right-click, at the pointer or under its button, unless the click is in a
	 * text field the menu does not take, which keeps the menu of the browser; the event then goes on
	 * to the menu of what holds the element.
	 * @param event The right-click.
	 */
	openOnContextMenu: (event: MouseEvent<Element>) => void;

	/**
	 * Close the menu.
	 * @param returnFocus Whether the focus goes back to where it was when the menu opened.
	 */
	close: (returnFocus: boolean) => void;
}

/**
 * Options of the {@link useMenu} hook.
 */
export interface MenuOptions {
	/**
	 * Whether a right-click opens the menu under its button rather than at the pointer, as for a row,
	 * whose menu hangs from its handle.
	 */
	contextMenuAtButton?: boolean;

	/**
	 * The elements whose text fields open the menu on a right-click rather than keeping the menu of
	 * the browser, as the fields of a value do; absent where every text field keeps it.
	 */
	textFieldsIn?: string;
}

/**
 * Closes the menu that is open, so that opening another closes it: one menu is open at a time.
 */
let closeOpenMenu: (() => void) | undefined;

/**
 * Keep the state of a ⋮ menu that a right-click opens as well, at the pointer: the innermost
 * element with a menu takes the click, so a nested card goes before its row and a row before its
 * card. Only one menu is open at a time, and closing it with the keyboard returns the focus to the
 * element that had it when the menu opened.
 * @param options Where a right-click opens the menu.
 * @returns The menu.
 */
export function useMenu({ contextMenuAtButton = false, textFieldsIn }: MenuOptions = {}): MenuControl {
	const [placement, setPlacement] = useState<MenuPlacement>();
	const buttonRef = useRef<HTMLButtonElement | null>(null);
	const returnTarget = useRef<HTMLElement | null>(null);
	const isOpen = placement !== undefined;

	const close = useCallback((returnFocus: boolean): void => {
		setPlacement(undefined);

		if (closeOpenMenu === closeThis.current) {
			closeOpenMenu = undefined;
		}

		// The focus is never left on the page: without an element to return to, the button takes it.
		if (returnFocus) {
			(returnTarget.current?.isConnected ? returnTarget.current : buttonRef.current)?.focus({ preventScroll: true });
		}

		returnTarget.current = null;
	}, []);

	const closeThis = useRef(() => close(false));

	const open = useCallback((next: MenuPlacement): void => {
		if (closeOpenMenu !== closeThis.current) {
			closeOpenMenu?.();
			returnTarget.current = _activeElement();
		}

		closeOpenMenu = closeThis.current;
		setPlacement(next);
	}, []);

	// A menu that goes while it is open no longer closes when another opens.
	useEffect(() => () => {
		if (closeOpenMenu === closeThis.current) {
			closeOpenMenu = undefined;
		}
	}, []);

	const openAtButton = useCallback((): void => open({ kind: 'button' }), [open]);

	const openAtPoint = useCallback((x: number, y: number): void => open({ kind: 'point', x, y }), [open]);

	const openBelow = useCallback((element: Element): void => {
		const bounds = element.getBoundingClientRect();

		open({ kind: 'point', x: bounds.left, y: bounds.bottom });
	}, [open]);

	const toggleAtButton = useCallback((): void => {
		if (isOpen) {
			close(true);
		} else {
			open({ kind: 'button' });
		}
	}, [isOpen, open, close]);

	const openOnContextMenu = useCallback((event: MouseEvent<Element>): void => {
		const field = event.target instanceof Element ? event.target.closest(TEXT_FIELD_SELECTOR) : null;

		if (field && !(textFieldsIn && field.closest(textFieldsIn))) {
			return;
		}

		event.preventDefault();
		event.stopPropagation();
		open(contextMenuAtButton ? { kind: 'button' } : { kind: 'point', x: event.clientX, y: event.clientY });
	}, [open, contextMenuAtButton, textFieldsIn]);

	return useMemo(() => ({ placement, buttonRef, openAtButton, openAtPoint, openBelow, toggleAtButton, openOnContextMenu, close }), [placement, openAtButton, openAtPoint, openBelow, toggleAtButton, openOnContextMenu, close]);
}

/**
 * The element of the page that has the focus.
 * @returns The element, or `null` where the focus is on the page itself.
 */
function _activeElement(): HTMLElement | null {
	const active = document.activeElement;

	return active instanceof HTMLElement && active !== document.body ? active : null;
}
