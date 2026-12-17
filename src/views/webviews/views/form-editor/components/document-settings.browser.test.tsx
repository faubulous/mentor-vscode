import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { ACCOUNT, DocumentViewOptions, ONTOLOGY, OWL_NAMESPACE, renderDocumentView, waitForFields } from '@src/utilities/mocks/document-view-fixtures';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

/**
 * Render the document settings, the rows of the metadata and the fields of the namespaces drawn.
 * @param options The document and the width of the view.
 * @returns What the test acts and looks with.
 */
async function renderSettings(options: DocumentViewOptions = {}) {
	const fixture = renderDocumentView({ view: 'settings', ...options });

	if (options.documentResource !== null) {
		await waitFor(() => expect(document.querySelector('.resource-card.is-metadata .statement-line')).not.toBeNull());
	}

	await waitForFields();

	return fixture;
}

/**
 * The entry of a section in the list of the sections.
 * @param name The name of the section.
 * @returns The entry.
 */
const entry = (name: 'Metadata' | 'Namespaces'): HTMLElement => within(screen.getByRole('tablist', { name: 'Sections' })).getByRole('tab', { name });

/**
 * The element of a section.
 * @param id The identifier of the section.
 * @returns The element.
 */
const section = (id: 'metadata' | 'namespaces'): HTMLElement => document.querySelector<HTMLElement>(`#document-settings-${id}`)!;

/**
 * The first control of the header shown while the document settings are, the language picker, as
 * they hide the view dropdown before it.
 * @returns The control.
 */
const firstHeaderControl = (): HTMLElement => screen.getByRole('button', { name: 'Language: English' });

/**
 * The fields of the namespaces, by row.
 * @returns The prefix and the IRI field of each row.
 */
const namespaceFields = (): HTMLElement[][] => Array.from(document.querySelectorAll('.namespace-list .object-list-item'), row => Array.from(row.querySelectorAll<HTMLElement>('.namespace-cell')));

/**
 * The row of the metadata the focus is in.
 * @returns The predicate of the row.
 */
const focusedPredicate = (): string | null | undefined => document.activeElement?.closest('.statement-line')?.getAttribute('data-predicate');

afterEach(() => {
	cleanup();
});

describe('DocumentSettings, in a real browser', () => {
	it('shows the sections as tabs in a row on a line, the word of the first on the text edge of the title, and the metadata under them, named by its tab alone', async () => {
		await renderSettings();

		const list = screen.getByRole('tablist', { name: 'Sections' });
		const range = document.createRange();
		const title = document.createRange();

		range.selectNodeContents(entry('Metadata'));
		title.selectNodeContents(document.querySelector('.document-header-title-field')!);

		expect(Math.abs(range.getBoundingClientRect().left - title.getBoundingClientRect().left)).toBeLessThanOrEqual(2);
		expect(entry('Namespaces').getBoundingClientRect().top).toBe(entry('Metadata').getBoundingClientRect().top);
		expect(entry('Namespaces').getBoundingClientRect().left).toBeGreaterThan(entry('Metadata').getBoundingClientRect().right);
		expect([list.getAttribute('aria-orientation'), getComputedStyle(list).borderBottomWidth]).toEqual(['horizontal', '1px']);
		expect(entry('Metadata').getAttribute('aria-selected')).toBe('true');
		expect(section('metadata').checkVisibility()).toBe(true);
		expect(section('namespaces').checkVisibility()).toBe(false);
		expect(within(section('metadata')).queryByRole('heading', { name: 'Metadata' })).toBeNull();
		expect(section('metadata').getBoundingClientRect().left).toBe(list.getBoundingClientRect().left);
		expect(section('metadata').getBoundingClientRect().top).toBeGreaterThan(list.getBoundingClientRect().bottom);
	});

	it('marks the selected tab by its underline on the line, not by a fill, and the others in a softer tone', async () => {
		await renderSettings();

		// A tab under the pointer is as bright as the selected one.
		await userEvent.hover(section('metadata'));

		const list = screen.getByRole('tablist', { name: 'Sections' });
		const selected = getComputedStyle(entry('Metadata'));
		const other = getComputedStyle(entry('Namespaces'));

		expect(entry('Metadata').getBoundingClientRect().bottom).toBe(list.getBoundingClientRect().bottom);
		expect(selected.borderBottomColor).not.toBe('rgba(0, 0, 0, 0)');
		expect(other.borderBottomColor).toBe('rgba(0, 0, 0, 0)');
		expect(selected.backgroundColor).toBe('rgba(0, 0, 0, 0)');
		expect(selected.color).not.toBe(other.color);
	});

	it('shows the rows of the ontology as an expanded card without its title bar, chevron, rail or lines, its rows starting on the edge of the section', async () => {
		await renderSettings();

		const card = section('metadata').querySelector<HTMLElement>('.resource-card.is-metadata')!;
		const list = card.querySelector<HTMLElement>('.statement-list')!;
		const firstRow = list.querySelector<HTMLElement>('.statement-line')!;

		expect(card.querySelector('.resource-card-title-bar, .resource-card-chevron')).toBeNull();
		expect(getComputedStyle(list, '::before').content).toBe('none');
		expect(getComputedStyle(firstRow, '::before').borderTopStyle).not.toBe('dotted');
		expect(getComputedStyle(firstRow, '::after').borderBottomStyle).not.toBe('solid');
		expect(firstRow.querySelector('.statement-cells')!.getBoundingClientRect().left).toBe(section('metadata').getBoundingClientRect().left);
		expect(focusedPredicate()).toBeUndefined();
		expect(Array.from(list.querySelectorAll('.statement-line'), row => row.getAttribute('data-predicate'))[0]).toBe('http://www.w3.org/1999/02/22-rdf-syntax-ns#type');
		expect(list.querySelector('.add-property-row')).not.toBeNull();
	});

	it('selects a section by a click on its tab, and by ← and → on the tabs, the focus staying on the tabs', async () => {
		await renderSettings();

		await userEvent.click(entry('Namespaces'));

		expect(section('namespaces').checkVisibility()).toBe(true);
		expect(section('metadata').checkVisibility()).toBe(false);
		expect(document.activeElement).toBe(entry('Namespaces'));

		await userEvent.keyboard('{ArrowLeft}');

		expect(entry('Metadata').getAttribute('aria-selected')).toBe('true');
		expect(document.activeElement).toBe(entry('Metadata'));
		expect([entry('Metadata').tabIndex, entry('Namespaces').tabIndex]).toEqual([0, -1]);

		await userEvent.keyboard('{End}');

		expect(section('namespaces').checkVisibility()).toBe(true);
	});

	it('keeps the rows of the namespaces, their handles included, within the column of the section', async () => {
		await renderSettings();
		await userEvent.click(entry('Namespaces'));

		const left = section('namespaces').getBoundingClientRect().left;
		const rows = Array.from(document.querySelectorAll<HTMLElement>('.namespace-list .object-list-item'));

		expect(rows.length).toBeGreaterThan(0);
		expect(rows.map(row => row.getBoundingClientRect().left - left)).toEqual(rows.map(() => 0));
	});

	it('goes from the header to the tabs by Ctrl+↓, into the section by Ctrl+↓, back to the tabs by Ctrl+↑ from its first row, and to the first control of the header by Ctrl+↑', async () => {
		await renderSettings();
		await act(async () => screen.getByRole('button', { name: 'Document settings' }).focus());

		await runCommand('focusNextRow');

		expect(document.activeElement).toBe(entry('Metadata'));

		await runCommand('focusNextRow');

		expect(section('metadata').contains(document.activeElement)).toBe(true);

		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(entry('Metadata'));

		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(firstHeaderControl());
	});

	it('goes to the next section by Ctrl+Alt+↓, selecting it and putting the focus on its first row, and back by Ctrl+Alt+↑', async () => {
		await renderSettings();
		await act(async () => entry('Metadata').focus());
		await runCommand('focusNextRow');

		await runCommand('focusNextCard');
		await waitForFields();

		expect(entry('Namespaces').getAttribute('aria-selected')).toBe('true');
		await waitFor(() => expect(document.activeElement).toBe(namespaceFields()[0][0]));

		await runCommand('focusPreviousCard');

		expect(entry('Metadata').getAttribute('aria-selected')).toBe('true');
		await waitFor(() => expect(section('metadata').contains(document.activeElement)).toBe(true));
	});

	it('enters a section where it had the focus when it was left', async () => {
		await renderSettings();

		const creator = section('metadata').querySelector<HTMLElement>('[data-predicate$="creator"] .statement-predicate .input-field')!;

		await act(async () => creator.focus());
		await userEvent.click(entry('Namespaces'));
		await userEvent.click(entry('Metadata'));
		await runCommand('focusNextRow');

		expect(document.activeElement).toBe(creator);
	});

	it('keeps the tabs where the view is narrow, the word of the first on the text edge of the title, and shows only the selected section', async () => {
		await renderSettings({ width: 600 });

		const range = document.createRange();
		const title = document.createRange();

		range.selectNodeContents(entry('Metadata'));
		title.selectNodeContents(document.querySelector('.document-header-title-field')!);

		expect(screen.getByRole('tablist', { name: 'Sections' }).checkVisibility()).toBe(true);
		expect(Math.abs(range.getBoundingClientRect().left - title.getBoundingClientRect().left)).toBeLessThanOrEqual(2);
		expect(section('metadata').checkVisibility()).toBe(true);
		expect(section('namespaces').checkVisibility()).toBe(false);
	});

	it('starts the resource describing a document that has none from Add property, with the focus in its type row, written at its start once its type is chosen, the rows staying where they are', async () => {
		const { host, describeDocument } = await renderSettings({ documentResource: null });

		await userEvent.click(within(section('metadata')).getByRole('button', { name: 'Add property' }));

		const input = within(section('metadata')).getByLabelText('Values');

		await waitFor(() => expect(document.activeElement).toBe(input));

		expect(host.submitted).toEqual([]);

		await userEvent.keyboard('owl:Ontology{Enter}');

		expect(host.submitted[0].operations).toEqual([{ op: 'addResource', subject: RdfDataFactory.namedNode('http://example.org'), types: [RdfDataFactory.namedNode(`${OWL_NAMESPACE}Ontology`)], before: ACCOUNT.subject }]);

		const card = section('metadata').querySelector('article');

		await act(async () => host.settle({ ok: true, version: 2 }));
		await describeDocument({ ...ONTOLOGY, subject: RdfDataFactory.namedNode('http://example.org') });

		expect(section('metadata').querySelector('article')).toBe(card);
		expect(card?.className).toBe('resource-card is-expanded is-metadata');
	});

	it('writes the type of the new resource where the focus leaves its card, keeping the card', async () => {
		const { host } = await renderSettings({ documentResource: null });

		await userEvent.click(within(section('metadata')).getByRole('button', { name: 'Add property' }));

		const input = within(section('metadata')).getByLabelText('Values');

		await waitFor(() => expect(document.activeElement).toBe(input));
		await userEvent.keyboard('owl:Ontology');
		await act(async () => input.blur());

		await waitFor(() => expect(host.submitted[0]?.operations).toEqual([{ op: 'addResource', subject: RdfDataFactory.namedNode('http://example.org'), types: [RdfDataFactory.namedNode(`${OWL_NAMESPACE}Ontology`)], before: ACCOUNT.subject }]));

		expect(within(section('metadata')).queryByLabelText('Values')).not.toBeNull();
	});

	it('leaves the field of the new resource for its row on Escape, and gives the resource up on Escape there, writing nothing, and offers Add property again', async () => {
		const { host } = await renderSettings({ documentResource: null });

		await userEvent.click(within(section('metadata')).getByRole('button', { name: 'Add property' }));
		await waitFor(() => expect(document.activeElement).toBe(within(section('metadata')).getByLabelText('Values')));
		await userEvent.keyboard('{Escape}');

		expect(document.activeElement).toBe(within(section('metadata')).getByLabelText('Values').closest('.statement-line'));

		await userEvent.keyboard('{Escape}');

		expect(within(section('metadata')).queryByLabelText('Values')).toBeNull();
		expect(within(section('metadata')).getByRole('button', { name: 'Add property' })).toBeTruthy();
		expect(host.submitted).toEqual([]);
	});

	it('tells that a read-only document describes no ontology', async () => {
		await renderSettings({ documentResource: null, readOnly: true });

		expect(within(section('metadata')).getByText('The document describes no ontology.')).toBeTruthy();
	});
});
