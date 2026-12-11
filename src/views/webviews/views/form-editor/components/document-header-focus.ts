/**
 * The controls at the end of the title row of the header, in their order: the view dropdown, the
 * language picker, the settings button and the ⋮ menu.
 */
const HEADER_CONTROL_SELECTOR = '.document-header-tools .header-control';

/**
 * Put the focus on the first control of the header of the form that is shown, the stop above the
 * view, as Ctrl+↑ from the first card or from the list of the sections goes back to it. While the
 * document settings are shown the view dropdown is hidden, and the language picker takes it.
 * @param root An element that holds the header.
 * @returns Whether a control took the focus.
 */
export function focusFirstHeaderControl(root: Element | null | undefined): boolean {
	const header = _headerOf(root);
	const control = Array.from(header?.querySelectorAll<HTMLElement>(HEADER_CONTROL_SELECTOR) ?? []).find(candidate => candidate.checkVisibility({ visibilityProperty: true }));

	control?.focus();

	return control !== undefined;
}

/**
 * Put the focus on the button of the document settings in the header of the form, as closing the
 * settings by Escape returns it there.
 * @param root An element that holds the header.
 * @returns Whether the button took the focus.
 */
export function focusSettingsButton(root: Element | null | undefined): boolean {
	const button = _headerOf(root)?.querySelector<HTMLElement>('.settings-button');

	button?.focus();

	return button !== undefined && button !== null;
}

/**
 * The header of the form, where it is the element or in it.
 * @param root An element that is or holds the header.
 * @returns The header, or `null` where there is none.
 */
function _headerOf(root: Element | null | undefined): Element | null {
	return root?.matches('.document-header') ? root : root?.querySelector('.document-header') ?? null;
}
