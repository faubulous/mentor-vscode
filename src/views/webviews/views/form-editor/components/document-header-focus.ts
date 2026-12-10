import { focusCardEdge } from './focus-stops';

/**
 * Put the focus on the end of the card of the header of the form, as Ctrl+↑ goes back from the
 * tabs: the last field of the card where it is expanded, else its chevron or its title.
 * @param header The header of the form.
 */
export function focusDocumentHeaderEnd(header: Element | null | undefined): void {
	const list = header?.querySelector<HTMLElement>('.resource-card.is-expanded > .resource-card-body > .statement-list');

	if (list && focusCardEdge(list, -1)) {
		return;
	}

	header?.querySelector<HTMLElement>('.resource-card-chevron, .document-header-title-field[tabindex]')?.focus();
}

/**
 * Put the focus on the selected tab of the header of the form, the stop between the header and
 * the view it shows; on the end of the card of the header where there are no tabs.
 * @param root An element that holds the header.
 */
export function focusSelectedViewTab(root: Element | null | undefined): void {
	const header = root?.matches('.document-header') ? root : root?.querySelector('.document-header');
	const tab = header?.querySelector<HTMLElement>('.view-tab[aria-selected="true"]');

	if (tab) {
		tab.focus();
	} else {
		focusDocumentHeaderEnd(header);
	}
}
