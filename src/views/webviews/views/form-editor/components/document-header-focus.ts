/**
 * Put the focus on the selected tab of the header of the form, the stop between the header and
 * the view it shows, as Ctrl+↑ from the first stop of a view goes back to it.
 * @param root An element that holds the header.
 * @returns Whether the tab took the focus.
 */
export function focusSelectedViewTab(root: Element | null | undefined): boolean {
	const header = root?.matches('.document-header') ? root : root?.querySelector('.document-header');
	const tab = header?.querySelector<HTMLElement>('.view-tab[aria-selected="true"]');

	tab?.focus();

	return tab !== undefined && tab !== null;
}
