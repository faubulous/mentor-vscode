import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { LANGUAGES, ONTOLOGY, ONTOLOGY_POSITION, renderDocumentView, SHORT_DESCRIPTION } from '@src/utilities/mocks/document-view-fixtures';
import { expectMenuUnder, runCommand } from '@src/utilities/mocks/webview-test-utils';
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
	it('starts its title, description and IRI on the edge of the cards, its icon in the margin before them, and ends its controls with the cards', async () => {
		renderDocumentView({ width: 1100 });
		await waitForVersion();

		const cardElement = document.querySelector<HTMLElement>('.form-block > .resource-card')!;
		const bounds = cardElement.getBoundingClientRect();
		// The inside of the frame of the card, which the header lines up with.
		const card = { left: bounds.left + cardElement.clientLeft, right: bounds.right - cardElement.clientLeft };
		const icon = header().querySelector('.type-icon')!.getBoundingClientRect();
		const more = within(header()).getByRole('button', { name: 'More actions' }).getBoundingClientRect();

		expect(Math.abs(textLeftOf('.document-header-title-field') - card.left)).toBeLessThanOrEqual(2);
		expect(Math.abs(textLeftOf('.document-header-description-text') - card.left)).toBeLessThanOrEqual(1);
		expect(Math.abs(textLeftOf('.document-header-iri') - card.left)).toBeLessThanOrEqual(1);
		expect([icon.width, icon.height]).toEqual([28, 28]);
		expect(Math.round(card.left - icon.right)).toBe(8);
		expect(Math.round(more.right)).toBe(Math.round(card.right));
	});

	it('starts its icon where the icons of the cards start, and its text a step after their text edge, where the view is too narrow for the margin', async () => {
		renderDocumentView({ width: 700 });
		await waitForVersion();

		const cardElement = document.querySelector<HTMLElement>('.form-block > .resource-card')!;
		// The inside of the frame of the card, which reaches past the column by the room the card keeps.
		const card = { left: cardElement.getBoundingClientRect().left + cardElement.clientLeft };
		const cardIcon = document.querySelector('.form-block .resource-card-title-bar .type-icon')!.getBoundingClientRect();
		const edge = textLeftOf('.form-block .resource-card-label');
		const icon = header().querySelector('.type-icon')!.getBoundingClientRect();

		// The icons share their left edge, in from the room the card keeps; the text of the header stands behind its larger icon.
		expect(icon.left).toBe(card.left + 8);
		expect(cardIcon.left).toBe(icon.left);
		expect(Math.round(edge - card.left)).toBe(8 + 20);
		expect(Math.abs(textLeftOf('.document-header-title-field') - (card.left + 8 + 38))).toBeLessThanOrEqual(2);
		expect(Math.abs(textLeftOf('.document-header-description-text') - (card.left + 8 + 38))).toBeLessThanOrEqual(1);
	});

	it('draws no line under the IRI, and starts the content shortly after it', async () => {
		renderDocumentView();
		await waitForVersion();

		const iri = header().querySelector('.document-header-iri')!.getBoundingClientRect();
		const card = document.querySelector('.form-block .resource-card')!.getBoundingClientRect();

		expect(getComputedStyle(header(), '::after').content).toBe('none');
		expect(Math.round(header().getBoundingClientRect().bottom - iri.bottom)).toBe(20);
		expect(Math.round(card.top - header().getBoundingClientRect().bottom)).toBe(10);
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

	it('cuts a long IRI at its end where it does not fit, the whole IRI in its tooltip', () => {
		const iri = 'https://w3id.org/semanticarts/ontology/gist/core/release/13.0.0/the-ontology';

		renderDocumentView({ width: 380, documentResource: { ...ONTOLOGY, description: SHORT_DESCRIPTION, subject: RdfDataFactory.namedNode(iri) } });

		const element = header().querySelector<HTMLElement>('.document-header-iri')!;

		expect(element.title).toBe(iri);
		expect(element.textContent).toBe(iri);
		expect(element.scrollWidth).toBeGreaterThan(element.clientWidth);
		expect(getComputedStyle(element).textOverflow).toBe('ellipsis');
	});

	it('opens the metadata on a click on the title, compact, with the focus in the title', async () => {
		renderDocumentView();
		await waitForVersion();

		await userEvent.click(within(header()).getByRole('button', { name: 'gist' }));

		await waitFor(() => expect(document.activeElement?.closest('.statement-line.is-card-label')?.getAttribute('aria-label')).toBe('rdfs:label'));
		expect(document.querySelector('.document-settings-section.is-selected')?.id).toBe('document-settings-metadata');
		expect(header().classList.contains('is-compact')).toBe(true);
		expect(header().querySelector('.document-header-description, .document-header-iri')).toBeNull();
		expect(within(header()).getByRole('button', { name: 'gist' }).tabIndex).toBe(-1);
	});

	it('is compact while the document settings are shown: its title row alone, in the height of the running head', async () => {
		renderDocumentView({ view: 'settings' });

		const row = header().querySelector<HTMLElement>('.document-header-title-row')!;
		const icon = header().querySelector('.type-icon')!.getBoundingClientRect();

		expect(Math.round(header().getBoundingClientRect().height)).toBe(30);
		expect(Math.round(row.getBoundingClientRect().height)).toBe(30);
		expect([icon.width, icon.height]).toEqual([16, 16]);
		expect(getComputedStyle(header().querySelector('.document-header-title-field')!).fontSize).toBe(getComputedStyle(row).fontSize);
	});

	it('looks the same compact in the running head as while the document settings are shown', async () => {
		renderDocumentView({ view: 'settings', runningHead: true });
		await waitForVersion();

		const runningHead = document.querySelector<HTMLElement>('.context-bar .document-header-title-row')!;
		const compact = header().querySelector<HTMLElement>('.document-header-title-row')!;
		const leftOf = (row: HTMLElement, selector: string): number => Math.round(row.querySelector(selector)!.getBoundingClientRect().left);
		const styleOf = (row: HTMLElement): string[] => {
			const title = getComputedStyle(row.querySelector('.document-header-title-field')!);

			return [title.fontSize, title.fontWeight, title.color];
		};

		for (const selector of ['.type-icon', '.document-header-title-field', '.document-header-version', '.language-picker', '.settings-button']) {
			expect(leftOf(runningHead, selector)).toBe(leftOf(compact, selector));
		}

		expect(styleOf(runningHead)).toEqual(styleOf(compact));
		expect(within(runningHead).getByRole('button', { name: 'gist' }).title).toBe('Back to the top');
	});

	it('does nothing on a click on the description, and offers Copy IRI and Reveal in Editor on a right-click', async () => {
		const { onRevealInTextEditor } = renderDocumentView();
		const before = header().innerHTML;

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

	it.each([
		['the header', header],
		['the running head', () => document.querySelector<HTMLElement>('.context-bar .document-header-title-row')!]
	])('opens the ⋮ menu of %s under its button, ending where the button ends, while both show it and another element of the page is a menu anchor', async (_name, controlsOf) => {
		renderDocumentView({ runningHead: true });

		// Another anchor of the page, such as the expander of a nested card, which the menu must not open under.
		const strayAnchor = document.body.appendChild(document.createElement('span'));

		strayAnchor.style.cssText = 'position: absolute; top: 400px; left: 0; width: 16px; height: 16px; anchor-name: --menu-button';

		try {
			const button = within(controlsOf()).getByRole('button', { name: 'More actions' });

			await userEvent.click(button);

			const menu = within(button.closest<HTMLElement>('.resource-card-menu')!).getByRole('menu', { name: 'Actions for the document' });

			expectMenuUnder(menu, button, 2);
		} finally {
			strayAnchor.remove();
		}
	});

	it('sets its controls at the end of the title row: the view, the language, the settings button and the ⋮ menu, walked in that order by Tab', async () => {
		renderDocumentView();

		const controls = [
			within(header()).getByRole('button', { name: 'View: Detailed' }),
			within(header()).getByRole('button', { name: 'Language: English' }),
			within(header()).getByRole('button', { name: 'Document settings' }),
			within(header()).getByRole('button', { name: 'More actions' })
		];

		const gaps = controls.slice(1).map((control, index) => Math.round(control.getBoundingClientRect().left - controls[index].getBoundingClientRect().right));

		expect(gaps).toEqual([16, 16, 8]);

		await act(async () => controls[0].focus());

		for (const control of controls.slice(1)) {
			await userEvent.tab();

			expect(document.activeElement).toBe(control);
		}
	});

	it('shows the document settings from its settings button, which stays pressed, the view dropdown hidden in its place, and the content again from it or by Escape', async () => {
		renderDocumentView();

		const settings = within(header()).getByRole('button', { name: 'Document settings' });
		const dropdown = within(header()).getByRole('button', { name: 'View: Detailed' });
		const left = settings.getBoundingClientRect().left;

		await userEvent.click(settings);

		expect(settings.getAttribute('aria-pressed')).toBe('true');
		expect(document.querySelector('.document-settings')).not.toBeNull();
		expect(dropdown.checkVisibility({ visibilityProperty: true })).toBe(false);
		expect(settings.getBoundingClientRect().left).toBe(left);
		expect(within(header()).getByRole('heading', { name: 'gist' })).toBeTruthy();

		await userEvent.click(settings);

		expect(settings.getAttribute('aria-pressed')).toBe('false');
		expect(document.querySelector('.document-settings')).toBeNull();

		await userEvent.click(settings);
		await act(async () => document.querySelector<HTMLElement>('.settings-section-entry[aria-selected="true"]')!.focus());
		await userEvent.keyboard('{Escape}');

		expect(document.querySelector('.document-settings')).toBeNull();
		expect(document.activeElement).toBe(settings);
	});

	it('goes by Ctrl+↓ from a control of the header into the document settings, and by Ctrl+↑ from their tabs back to the first control shown', async () => {
		renderDocumentView({ view: 'settings' });

		const language = within(header()).getByRole('button', { name: 'Language: English' });

		await act(async () => language.focus());

		expect(await runCommand('focusNextRow')).toBe(true);
		expect(document.activeElement?.classList.contains('settings-section-entry')).toBe(true);

		expect(await runCommand('focusPreviousRow')).toBe(true);
		expect(document.activeElement).toBe(language);
	});

	it('opens the menu of the view dropdown by ↓ under its right edge, the current view ticked and focused, and shows the view chosen in it', async () => {
		renderDocumentView();

		const dropdown = within(header()).getByRole('button', { name: 'View: Detailed' });

		await act(async () => dropdown.focus());
		await userEvent.keyboard('{ArrowDown}');

		const menu = screen.getByRole('menu', { name: 'View' });
		const detailed = within(menu).getByRole('menuitemradio', { name: 'Detailed' });
		const bounds = menu.getBoundingClientRect();

		expect(document.activeElement).toBe(detailed);
		expect(detailed.querySelector('.form-menu-tick vscode-icon')).not.toBeNull();
		expect(within(menu).getByRole('menuitemradio', { name: 'Single line' }).querySelector('.form-menu-tick vscode-icon')).toBeNull();
		expect(Math.round(bounds.top - dropdown.getBoundingClientRect().bottom)).toBe(2);
		expect(Math.round(bounds.right)).toBe(Math.round(dropdown.getBoundingClientRect().right));
		expect(bounds.width).toBeGreaterThanOrEqual(140);

		await userEvent.keyboard('{ArrowDown}{Enter}');

		expect(within(header()).getByRole('button', { name: 'View: Single line' })).toBe(document.activeElement);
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

		await userEvent.click(within(header()).getByRole('button', { name: 'View: Detailed' }));
		await userEvent.click(within(screen.getByRole('menu', { name: 'View' })).getByText('Single line'));

		const titleBar = card().querySelector<HTMLElement>('.resource-card-title-bar')!;
		const label = within(titleBar).getByText('Account');
		const description = within(titleBar).getByText('A record of what is owed');

		expect(card().classList.contains('is-one-line')).toBe(true);
		// Its title bar is the whole card, with no room under it.
		expect(card().clientHeight).toBe(titleBar.getBoundingClientRect().height);
		expect(description.getBoundingClientRect().left).toBeGreaterThan(label.getBoundingClientRect().right);
		expect(getComputedStyle(description).color).not.toBe(getComputedStyle(label).color);

		await userEvent.click(within(header()).getByRole('button', { name: 'View: Single line' }));
		await userEvent.click(within(screen.getByRole('menu', { name: 'View' })).getByText('Detailed'));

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

	it('titles a document no resource describes by its file name on the edge of the cards, with no icon, no IRI, and only the toggles of the form in its menu', async () => {
		const { onHideInferred } = renderDocumentView({ documentResource: null });

		expect(within(header()).getByRole('heading', { name: 'gist.ttl' })).toBeTruthy();
		expect(header().querySelector('.type-icon, .document-header-iri')).toBeNull();
		expect(Math.abs(textLeftOf('.document-header-title-field') - document.querySelector('.form-block > .resource-card')!.getBoundingClientRect().left)).toBeLessThanOrEqual(2);

		await userEvent.click(within(header()).getByRole('button', { name: 'More actions' }));

		expect(within(screen.getByRole('menu')).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Hide Inferred Statements']);

		await userEvent.click(screen.getByText('Hide Inferred Statements'));

		expect(onHideInferred).toHaveBeenCalledOnce();
	});
});
