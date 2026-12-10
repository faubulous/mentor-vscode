import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { LANGUAGES, ONTOLOGY, ONTOLOGY_POSITION, renderDocumentView, SHORT_DESCRIPTION } from '@src/utilities/mocks/document-view-fixtures';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { TEST_SUBJECT } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

/**
 * The header of the form.
 * @returns The element.
 */
const header = (): HTMLElement => document.querySelector<HTMLElement>('.document-header')!;

/**
 * The left edge of the text of the element a selector matches in the document.
 * @param selector The selector.
 * @returns The edge.
 */
function textLeftOf(selector: string): number {
	const range = document.createRange();

	range.selectNodeContents(document.querySelector(selector)!);

	return range.getBoundingClientRect().left;
}

/**
 * Wait until the header shows the statements of its resource, as its version needs them.
 */
async function waitForVersion(): Promise<void> {
	await waitFor(() => expect(header().querySelector('.document-header-version')).not.toBeNull());
}

afterEach(() => {
	cleanup();
});

describe('DocumentHeader, in a real browser', () => {
	it('starts its title, description, IRI and the word of the Content tab where the labels of the cards start, its tile centred over theirs', async () => {
		renderDocumentView();
		await waitForVersion();

		const card = document.querySelector<HTMLElement>('.form-block .resource-card')!;
		const edge = textLeftOf('.form-block .resource-card-label');
		const tile = header().querySelector('.type-tile')!.getBoundingClientRect();
		const cardTile = card.querySelector('.type-tile')!.getBoundingClientRect();

		expect(Math.abs(textLeftOf('.document-header-title-field') - edge)).toBeLessThanOrEqual(2);
		expect(Math.abs(textLeftOf('.document-header-description-text') - edge)).toBeLessThanOrEqual(1);
		expect(Math.abs(textLeftOf('.document-header-iri') - edge)).toBeLessThanOrEqual(1);
		expect(Math.abs(textLeftOf('.view-tab:not(.is-icon)') - edge)).toBeLessThanOrEqual(1);
		expect([tile.width, tile.height]).toEqual([22, 22]);
		expect(tile.left + tile.width / 2).toBe(cardTile.left + cardTile.width / 2);
	});

	it('shows the title, the version, the description and the IRI, with no chevron and nothing that opens', async () => {
		renderDocumentView();
		await waitForVersion();

		expect(within(header()).getByRole('heading', { name: 'gist' })).toBeTruthy();
		expect(header().querySelector('.document-header-version')?.textContent).toBe('13.0.0');
		expect(header().querySelector('.document-header-description-text')?.textContent).toBe(SHORT_DESCRIPTION);
		expect(header().querySelector('.document-header-iri')?.textContent).toBe(TEST_SUBJECT.value);
		expect(header().querySelector('.resource-card-chevron, article, [role="button"]')).toBeNull();
	});

	it('sets the version after the title, and drops it where the view is very narrow', async () => {
		renderDocumentView();
		await waitForVersion();

		const title = header().querySelector('.document-header-title-field')!.getBoundingClientRect();
		const version = header().querySelector('.document-header-version')!.getBoundingClientRect();

		expect(Math.round(version.left - title.right)).toBe(10);
		expect(version.bottom).toBeLessThanOrEqual(title.bottom);

		cleanup();
		renderDocumentView({ width: 500 });
		await waitForVersion();

		expect(header().querySelector<HTMLElement>('.document-header-version')!.checkVisibility()).toBe(false);
	});

	it('cuts a long IRI in the middle where it does not fit, keeping its end', () => {
		const iri = 'https://w3id.org/semanticarts/ontology/gist/core/release/13.0.0/the-ontology';

		renderDocumentView({ width: 380, documentResource: { ...ONTOLOGY, description: SHORT_DESCRIPTION, subject: RdfDataFactory.namedNode(iri) } });

		const start = header().querySelector<HTMLElement>('.document-header-iri-start')!;
		const end = header().querySelector<HTMLElement>('.document-header-iri-end')!;

		expect(header().querySelector<HTMLElement>('.document-header-iri')!.title).toBe(iri);
		expect(iri.endsWith(end.textContent ?? '')).toBe(true);
		expect(end.scrollWidth).toBeLessThanOrEqual(end.clientWidth);
		expect(start.scrollWidth).toBeGreaterThan(start.clientWidth);
		expect(getComputedStyle(start).textOverflow).toBe('ellipsis');
	});

	it('does nothing on a click, and offers Copy IRI and Reveal in Editor on a right-click', async () => {
		const { onRevealInTextEditor } = renderDocumentView();
		const before = header().innerHTML;

		await userEvent.click(header().querySelector<HTMLElement>('.document-header-title-field')!);
		await userEvent.click(header().querySelector<HTMLElement>('.document-header-description-text')!);

		expect(header().innerHTML).toBe(before);

		await userEvent.click(header().querySelector<HTMLElement>('.document-header-title-field')!, { button: 'right' });

		const menu = screen.getByRole('menu');

		expect(within(menu).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Copy IRI', 'Reveal in Editor']);

		await userEvent.click(within(menu).getByText('Reveal in Editor'));

		expect(onRevealInTextEditor).toHaveBeenCalledWith(ONTOLOGY_POSITION);
	});

	it('offers the actions of the resource, then the toggles of the form, in its ⋮ menu', async () => {
		const { onHideInferred } = renderDocumentView();

		await userEvent.click(within(header()).getByRole('button', { name: 'More actions' }));

		const items = within(screen.getByRole('menu')).getAllByRole('menuitem').map(item => item.textContent);

		expect(items).toEqual(['Copy IRI', 'Reveal in Editor', 'Hide Inferred Statements']);

		await userEvent.click(screen.getByText('Hide Inferred Statements'));

		expect(onHideInferred).toHaveBeenCalledOnce();
	});

	it('is walked by Tab from the language to the ⋮ menu and on to the tabs, and by Ctrl+↓ from its tools to the tabs', async () => {
		renderDocumentView();

		const language = within(header()).getByRole('button', { name: 'Language: English' });
		const menu = within(header()).getByRole('button', { name: 'More actions' });
		const content = within(header()).getByRole('tab', { name: 'Content' });

		await act(async () => language.focus());
		await userEvent.tab();

		expect(document.activeElement).toBe(menu);

		await userEvent.tab();

		expect(document.activeElement).toBe(content);

		await act(async () => menu.focus());

		expect(await runCommand('focusNextRow')).toBe(true);
		expect(document.activeElement).toBe(content);
	});

	it('shows the density switch at the end of the tabs while the content is shown, and not on the document settings, where the header stays as it is', async () => {
		renderDocumentView();

		expect(header().querySelector('.view-tabs-end .density-switch')).not.toBeNull();

		await userEvent.click(within(header()).getByRole('tab', { name: 'Document settings' }));

		expect(header().querySelector('.density-switch')).toBeNull();
		expect(within(header()).getByRole('heading', { name: 'gist' })).toBeTruthy();
	});

	it('opens the language menu under its button, every language first, each language by its own name', async () => {
		const onChoose = vi.fn();

		renderDocumentView({ languages: { ...LANGUAGES, onChoose } });

		const button = within(header()).getByRole('button', { name: 'Language: English' });

		await userEvent.click(button);

		const menu = screen.getByRole('menu', { name: 'Languages' });
		const items = within(menu).getAllByRole('menuitemradio').map(item => item.textContent);

		expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(button.getBoundingClientRect().bottom - 1);
		expect(items).toEqual(['All languages', 'Deutschde', 'Englishen']);

		await userEvent.click(within(menu).getByText('Deutsch'));

		expect(onChoose).toHaveBeenCalledWith({ kind: 'language', language: 'de' });
		expect(document.activeElement).toBe(button);
	});

	it('names all languages while every language is shown, and a language by its tag where its name is not known', () => {
		renderDocumentView({ languages: { ...LANGUAGES, allLanguages: true } });

		expect(within(header()).getByRole('button', { name: 'Language: All languages' })).toBeTruthy();

		cleanup();
		renderDocumentView({ languages: { languageTags: { 'x-mentor': 'x-Mentor' }, activeLanguage: 'x-mentor', allLanguages: false, onChoose: vi.fn() } });

		expect(within(header()).getByRole('button', { name: 'Language: x-Mentor' })).toBeTruthy();
	});

	it('shows no language picker for a document without language tags', () => {
		renderDocumentView({ languages: null });

		expect(within(header()).queryByRole('button', { name: /^Language/ })).toBeNull();
	});

	it('switches the cards of the list to one line each from its tool, the description muted after the label, and back', async () => {
		renderDocumentView();

		const card = (): HTMLElement => document.querySelector<HTMLElement>('.form-block > .resource-card')!;

		expect(document.querySelector('.resource-card-description')).toBeNull();

		await userEvent.click(within(header()).getByRole('button', { name: 'Single line' }));

		const titleBar = card().querySelector<HTMLElement>('.resource-card-title-bar')!;
		const label = within(titleBar).getByText('Account');
		const description = within(titleBar).getByText('A record of what is owed');

		expect(card().classList.contains('is-one-line')).toBe(true);
		expect(card().getBoundingClientRect().height).toBe(titleBar.getBoundingClientRect().height + 1);
		expect(description.getBoundingClientRect().left).toBeGreaterThan(label.getBoundingClientRect().right);
		expect(getComputedStyle(description).color).not.toBe(getComputedStyle(label).color);

		await userEvent.click(within(header()).getByRole('button', { name: 'Detailed' }));

		expect(card().classList.contains('is-one-line')).toBe(false);
	});

	it('offers Show more under a long description, which shows it whole and cuts it again', async () => {
		renderDocumentView({ description: 'A long description. '.repeat(40) });

		const text = header().querySelector<HTMLElement>('.document-header-description-text')!;

		await waitFor(() => expect(within(header()).queryByRole('button', { name: 'Show more' })).not.toBeNull());

		const cutHeight = text.getBoundingClientRect().height;

		await userEvent.click(within(header()).getByRole('button', { name: 'Show more' }));

		expect(text.getBoundingClientRect().height).toBeGreaterThan(cutHeight);

		await userEvent.click(within(header()).getByRole('button', { name: 'Show less' }));

		expect(text.getBoundingClientRect().height).toBe(cutHeight);
	});

	it('offers no Show more under a description that fits', () => {
		renderDocumentView();

		expect(within(header()).queryByRole('button', { name: 'Show more' })).toBeNull();
	});

	it('titles a document no resource describes by its file name, with no tile, no IRI, and only the toggles of the form in its menu', async () => {
		const { onHideInferred } = renderDocumentView({ documentResource: null });

		expect(within(header()).getByRole('heading', { name: 'gist.ttl' })).toBeTruthy();
		expect(header().querySelector('.type-tile, .document-header-iri')).toBeNull();
		expect(Math.abs(textLeftOf('.document-header-title-field') - textLeftOf('.view-tab:not(.is-icon)'))).toBeLessThanOrEqual(2);

		await userEvent.click(within(header()).getByRole('button', { name: 'More actions' }));

		expect(within(screen.getByRole('menu')).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Hide Inferred Statements']);

		await userEvent.click(screen.getByText('Hide Inferred Statements'));

		expect(onHideInferred).toHaveBeenCalledOnce();
	});
});
