import { FormEditorView } from '../state/form-editor-view';
import { useState } from 'react';
import { NamedNode } from '@rdfjs/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { createEditingHostStub, EditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createIriView, createLiteralView, createProperty, TEST_SUBJECT, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ResourceCardHeaderData } from '../form-editor-model';
import { useDocumentHeaderDraft } from '../hooks/use-document-header-draft';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { DocumentHeader } from './document-header';
import { LanguagePickerProps } from './language-picker';
import { ResourceCard } from './resource-card';

const DC = 'http://purl.org/dc/terms/';
const RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';

const SHORT_DESCRIPTION = 'A minimalist upper ontology for the enterprise.';

/**
 * The statements of the ontology, with a description.
 * @param description The text of the description.
 * @returns The statements.
 */
const bodyWith = (description: string) => withAnchors({
	subject: TEST_SUBJECT,
	predicates: [
		createProperty('rdf:type', [createIriView('owl:Ontology', 'Ontology')]),
		createProperty('rdfs:label', [createLiteralView('gist', 'en')]),
		createProperty('owl:versionInfo', [createLiteralView('13.0.0')]),
		createProperty('dcterms:description', [createLiteralView(description, 'en')]),
		createProperty('dcterms:creator', [createLiteralView('Semantic Arts')])
	]
});

const HEADER = createResourceListItem('gist', {
	subject: TEST_SUBJECT,
	label: 'gist',
	localPart: 'Tree',
	types: createTypePills('Ontology')
});

const OWL_NAMESPACE = 'http://www.w3.org/2002/07/owl#';

const ACCOUNT = createResourceListItem('Account', { description: 'A record of what is owed', types: createTypePills('Class'), usageCount: 2 });

const LANGUAGES: LanguagePickerProps = { languageTags: { en: 'en', de: 'de' }, activeLanguage: 'en', allLanguages: false, onChoose: () => undefined };

/**
 * What a header is rendered with in a test.
 */
interface HeaderOptions {
	/**
	 * The resource describing the document; `null` renders the plain header with the file name.
	 */
	documentResource?: ResourceCardHeaderData | null;

	/**
	 * The language picker; `null` where the document writes no language tags.
	 */
	languages?: LanguagePickerProps | null;

	/**
	 * Whether the document is read-only.
	 */
	readOnly?: boolean;

	/**
	 * The text of the description of the ontology.
	 */
	description?: string;
}

/**
 * Render the header of the form above the card of another resource, the header expanding and
 * collapsing as the form does.
 * @param options The resource, the languages and whether the document can be written.
 * @returns The host the edits go to, and what the tools and the menu of the form were called with.
 */
function renderHeader(options: HeaderOptions = {}) {
	const { readOnly = false, description = SHORT_DESCRIPTION } = options;
	const documentResource = options.documentResource === null ? undefined : options.documentResource ?? { ...HEADER, description };
	const languages = options.languages === null ? undefined : options.languages ?? LANGUAGES;
	const host: EditingHostStub = createEditingHostStub();
	const editing = new EditingController(host);
	const dataService = createResourceDataServiceStub([bodyWith(description)]);
	const onHideInferred = vi.fn();
	const namespaces = [{ prefix: 'owl', iri: OWL_NAMESPACE }];
	let describe: (resource: ResourceCardHeaderData) => void = () => undefined;

	/**
	 * The header and a card, the header holding whether it is expanded, and the document which
	 * resource describes it.
	 */
	function Harness(): React.JSX.Element {
		const [expanded, setExpanded] = useState(false);
		const [oneLine, setOneLine] = useState(false);
		const [view, setView] = useState<FormEditorView>('content');
		const [described, setDescribed] = useState(documentResource);
		const resources = described ? [{ ...described, propertyCount: 1 }, ACCOUNT] : [ACCOUNT];
		const draft = useDocumentHeaderDraft({ documentResource: described?.subject as NamedNode | undefined, resources, namespaces, editing, onOpen: () => setExpanded(true) });

		describe = setDescribed;

		return (
			<div className="form-editor" style={{ width: 1000, height: 'auto', overflow: 'visible' }}>
				<FormEditorContext.Provider value={{ readOnly, editing: readOnly ? undefined : editing, namespaces, languageTags: languages?.languageTags ?? {}, resources: [ACCOUNT], oneLine, onRenameResource: vi.fn(), labelPredicates: [RdfDataFactory.namedNode(RDFS_LABEL)], descriptionPredicates: [RdfDataFactory.namedNode(`${DC}description`)], markdownPredicates: [RdfDataFactory.namedNode(`${DC}description`)] }}>
					<div className="form-editor-scroll" style={{ overflow: 'visible' }}>
						<div className="form-editor-content">
							<DocumentHeader
								fileName="gist.ttl"
								documentResource={described}
								dataService={dataService}
								expanded={draft.opening || expanded}
								onToggle={() => setExpanded(!expanded)}
								draft={draft}
								tools={{ languages }}
								formMenuItems={[{ label: 'Hide Inferred Statements', onSelect: onHideInferred }]}
								tabs={{ view, onChange: setView, onEnterView: () => false, panelId: 'view' }}
								density={{ oneLine, onChange: setOneLine }}
							/>
							<div className="form-block is-resource">
								<ResourceCard cardHeader={ACCOUNT} dataService={dataService} expanded={false} onToggle={() => undefined} />
							</div>
						</div>
					</div>
				</FormEditorContext.Provider>
			</div>
		);
	}

	render(<Harness />);

	/**
	 * Show the document as a resource describes it from now on.
	 * @param resource The resource.
	 */
	const describeDocument = async (resource: ResourceCardHeaderData): Promise<void> => {
		await act(async () => describe(resource));
	};

	return { host, onHideInferred, describeDocument };
}

/**
 * The header of the form.
 * @returns The element.
 */
const header = (): HTMLElement => document.querySelector<HTMLElement>('.document-header')!;

/**
 * The left edge of the element a selector matches in the header.
 * @param selector The selector.
 * @returns The edge.
 */
const leftOf = (selector: string): number => header().querySelector(selector)!.getBoundingClientRect().left;

/**
 * The left edge of the text of the element a selector matches in the header, as a field sets its
 * text in from its box.
 * @param selector The selector.
 * @returns The edge.
 */
function textLeftOf(selector: string): number {
	const range = document.createRange();

	range.selectNodeContents(header().querySelector(selector)!);

	return range.getBoundingClientRect().left;
}

/**
 * Wait until the header shows the statements of its resource, as its title and version need them.
 */
async function waitForVersion(): Promise<void> {
	await waitFor(() => expect(header().querySelector('.document-header-version')).not.toBeNull());
}

/**
 * Expect the focus in the row of a property of the expanded header.
 * @param value The text of the value of the property.
 */
async function expectFocusInRowOf(value: string): Promise<void> {
	await waitFor(() => {
		const row = document.activeElement?.closest('.statement-line');

		expect(row?.textContent).toContain(value);
	});
}

/**
 * Expand the header by its chevron.
 */
async function expandHeader(): Promise<void> {
	await userEvent.click(within(header()).getAllByRole('button', { name: /^Expand/ })[0]);
	await waitFor(() => expect(header().querySelector('article')?.classList.contains('is-expanded')).toBe(true));
}

/**
 * The input of the field of the IRI in an element.
 * @param element The element.
 * @returns The input, or `undefined` where there is no field.
 */
function iriInputOf(element: HTMLElement): HTMLInputElement | null | undefined {
	return element.querySelector('.resource-card-iri-field')?.shadowRoot?.querySelector('input');
}

afterEach(() => {
	cleanup();
});

describe('DocumentHeader, in a real browser', () => {
	it('starts its title, description, IRI and first tab where the labels of the cards start, its tile centred over theirs and its chevron over theirs', async () => {
		renderHeader();
		await waitForVersion();

		const card = document.querySelector<HTMLElement>('.form-block .resource-card')!;
		const edge = card.querySelector('.resource-card-label')!.getBoundingClientRect().left;
		const iri = header().querySelector<HTMLElement>('.document-header-iri')!;
		const tab = header().querySelector<HTMLElement>('.view-tab')!;
		const tile = header().querySelector('.type-tile')!.getBoundingClientRect();
		const cardTile = card.querySelector('.type-tile')!.getBoundingClientRect();

		expect(header().querySelector('.resource-card-iri')).toBeNull();
		expect(iri.textContent).toBe(HEADER.subject.value);
		expect(Math.abs(iri.getBoundingClientRect().left + parseFloat(getComputedStyle(iri).paddingLeft) - edge)).toBeLessThanOrEqual(1);
		expect(Math.abs(leftOf('.document-header-description-text') - edge)).toBeLessThanOrEqual(1);
		expect(Math.abs(textLeftOf('.document-header-title-field') - edge)).toBeLessThanOrEqual(2);
		expect(Math.abs(tab.getBoundingClientRect().left - edge)).toBeLessThanOrEqual(1);

		expect([tile.width, tile.height]).toEqual([22, 22]);
		expect(tile.left + tile.width / 2).toBe(cardTile.left + cardTile.width / 2);
		expect(leftOf('.resource-card-chevron')).toBe(card.querySelector('.resource-card-chevron')!.getBoundingClientRect().left);
	});

	it('ends in the tabs, which Ctrl+↓ from its chevron goes on to, the density switch at their end', async () => {
		renderHeader();
		await waitForVersion();

		const chevron = within(header()).getByRole('button', { name: /^Expand / });
		const tabs = header().querySelector<HTMLElement>('.view-tabs')!;

		expect(header().lastElementChild).toBe(tabs);
		expect(tabs.querySelector('.view-tabs-end .density-switch')).not.toBeNull();

		await act(async () => chevron.focus());

		expect(await runCommand('focusNextRow', chevron)).toBe(true);
		expect(document.activeElement).toBe(within(header()).getByRole('tab', { name: 'Content' }));
	});

	it('shows the title in its title row, after the tile and with no label of the type, and the language and the menu at the end of the row', async () => {
		renderHeader();
		await waitForVersion();

		const bar = header().querySelector<HTMLElement>('.resource-card-title-bar')!;
		const title = header().querySelector<HTMLElement>('.document-header-title-field')!;

		expect(bar.querySelector('.type-tile + .document-header-title')).not.toBeNull();
		expect(bar.querySelector('.type-tile')!.textContent).toBe('');
		expect(getComputedStyle(title).fontSize).toBe('20px');
		expect(getComputedStyle(title).fontWeight).toBe('600');
		expect(bar.querySelector('.density-switch')).toBeNull();
		expect(bar.getBoundingClientRect().height).toBeGreaterThanOrEqual(30);
	});

	it('shows its IRI in the title bar after the tile of its type while expanded, and no title: its rows follow the title bar, the label titling them', async () => {
		renderHeader();
		await waitForVersion();
		await expandHeader();
		await waitFor(() => expect(header().querySelector('.statement-line')).not.toBeNull());

		expect(header().querySelector('.document-header-title')).toBeNull();
		expect(header().querySelector('.document-header-iri')).toBeNull();
		await waitFor(() => expect(iriInputOf(header())?.value).toBe(HEADER.prefixedName));
		expect(header().querySelector('.resource-card-title-bar > .type-tile + .resource-card-iri')).not.toBeNull();

		const input = iriInputOf(header())!;
		const textLeft = input.getBoundingClientRect().left + parseFloat(getComputedStyle(input).paddingLeft);

		expect(Math.abs(textLeft - header().querySelector('.type-tile')!.getBoundingClientRect().right - 6)).toBeLessThanOrEqual(2);

		expect(header().querySelector(`.statement-line[data-predicate="${RDFS_LABEL}"]`)?.classList.contains('is-card-label')).toBe(true);
	});

	it('sets the version after the title, on its baseline', async () => {
		renderHeader();
		await waitForVersion();

		const title = header().querySelector('.document-header-title-field')!.getBoundingClientRect();
		const version = header().querySelector('.document-header-version')!.getBoundingClientRect();

		expect(version.left).toBeGreaterThan(title.right);
		expect(version.bottom).toBeGreaterThan(title.top + title.height / 2);
		expect(version.bottom).toBeLessThanOrEqual(title.bottom);
	});

	it('stays collapsed on a click on its bar, which only its chevron expands', async () => {
		renderHeader();

		const card = header().querySelector('article')!;
		const bar = card.querySelector<HTMLElement>('.resource-card-title-bar')!;

		await userEvent.click(card.querySelector<HTMLElement>('.type-tile')!);
		await userEvent.click(bar.querySelector<HTMLElement>('.resource-card-title-end')!);

		expect(card.classList.contains('is-expanded')).toBe(false);
		expect(getComputedStyle(bar).cursor).not.toBe('pointer');

		await expandHeader();
	});

	it('expands at the row of the version when the version is clicked, the description giving way to the rows', async () => {
		renderHeader();
		await waitForVersion();

		expect(header().querySelector('.document-header-description')).not.toBeNull();

		await userEvent.click(header().querySelector<HTMLElement>('.document-header-version')!);
		await expectFocusInRowOf('13.0.0');

		expect(header().querySelector('.document-header-description')).toBeNull();
		expect(Math.abs(leftOf('.statement-line .statement-predicate') - leftOf('.type-tile'))).toBeLessThanOrEqual(1);
	});

	it('expands with the focus in the value of the label when the title is clicked, the caret at its end, and only expands a read-only document', async () => {
		renderHeader();
		await waitForVersion();

		await userEvent.click(header().querySelector<HTMLElement>('.document-header-title-field')!);
		await expectFocusInRowOf('gist');

		const field = document.activeElement as HTMLTextAreaElement;

		expect(field.closest('.statement-line')?.getAttribute('data-predicate')).toBe(RDFS_LABEL);
		expect(field.classList.contains('literal-field-input')).toBe(true);
		expect([field.selectionStart, field.selectionEnd]).toEqual([field.value.length, field.value.length]);

		cleanup();
		renderHeader({ readOnly: true });
		await waitForVersion();

		await userEvent.click(header().querySelector<HTMLElement>('.document-header-title-field')!);
		await waitFor(() => expect(header().querySelector(`.statement-line[data-predicate="${RDFS_LABEL}"]`)).not.toBeNull());
	});

	it('expands with the description open for editing when the description is clicked', async () => {
		renderHeader();
		await waitForVersion();

		await userEvent.click(header().querySelector<HTMLElement>('.document-header-description-text')!);
		await waitFor(() => expect(document.activeElement?.classList.contains('ProseMirror')).toBe(true));

		expect(document.activeElement?.closest('.statement-line')?.getAttribute('data-predicate')).toBe(`${DC}description`);
	});

	it('opens the language menu under its button, every language first, each language by its own name', async () => {
		const onChoose = vi.fn();

		renderHeader({ languages: { ...LANGUAGES, onChoose } });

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
		renderHeader({ languages: { ...LANGUAGES, allLanguages: true } });

		expect(within(header()).getByRole('button', { name: 'Language: All languages' })).toBeTruthy();

		cleanup();
		renderHeader({ languages: { languageTags: { 'x-mentor': 'x-Mentor' }, activeLanguage: 'x-mentor', allLanguages: false, onChoose: vi.fn() } });

		expect(within(header()).getByRole('button', { name: 'Language: x-Mentor' })).toBeTruthy();
	});

	it('shows no language picker for a document without language tags', () => {
		renderHeader({ languages: null });

		expect(within(header()).queryByRole('button', { name: /^Language/ })).toBeNull();
	});

	it('switches the cards of the list to one line each from its tool, the description muted after the label, and back', async () => {
		renderHeader();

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
		expect(within(titleBar).getByTitle('2 usages')).toBeTruthy();

		await userEvent.click(within(header()).getByRole('button', { name: 'Detailed' }));

		expect(card().classList.contains('is-one-line')).toBe(false);
		expect(document.querySelector('.resource-card-description')).toBeNull();
	});

	it('offers the toggles of the form after the actions of the resource in its menu', async () => {
		const { onHideInferred } = renderHeader();

		await userEvent.click(within(header()).getByRole('button', { name: 'More actions' }));

		const items = [...screen.getByRole('menu').querySelectorAll('[role^="menuitem"]')].map(item => item.textContent ?? '');

		expect(items[items.length - 1]).toContain('Hide Inferred Statements');
		expect(items.some(item => item.includes('Reveal'))).toBe(false);

		await userEvent.click(screen.getByText('Hide Inferred Statements'));

		expect(onHideInferred).toHaveBeenCalledOnce();
	});

	it('shows the whole IRI of a resource without a prefixed name in its field, as wide as its text', async () => {
		renderHeader({ documentResource: { ...HEADER, prefixedName: undefined } });
		await expandHeader();
		await waitFor(() => expect(iriInputOf(header())?.value).toBe(TEST_SUBJECT.value));

		const input = iriInputOf(header())!;

		expect(input.scrollWidth).toBeLessThanOrEqual(input.clientWidth);
		expect(input.clientWidth).toBeLessThan(TEST_SUBJECT.value.length * 12);
	});

	it('shows the IRI by its prefixed name, as wide as its text, and whole while the field has the focus', async () => {
		const namespace = `http://example.org/${'a-namespace-that-runs-long/'.repeat(8)}`;

		renderHeader({ documentResource: { ...HEADER, subject: RdfDataFactory.namedNode(`${namespace}Tree`), prefixedName: 'long:Tree', localPart: 'Tree' } });
		await expandHeader();
		await waitFor(() => expect(iriInputOf(header())?.value).toBe('long:Tree'));

		expect(iriInputOf(header())!.clientWidth).toBeLessThan('long:Tree'.length * 12);

		await userEvent.click(header().querySelector<HTMLElement>('.resource-card-iri .resource-card-iri-field')!);

		const input = iriInputOf(header())!;

		expect(input.value).toBe(`${namespace}Tree`);
		expect(input.clientWidth).toBeGreaterThan('long:Tree'.length * 20);
		expect(header().querySelector('.resource-card-chevron')).not.toBe(document.activeElement);

		await userEvent.keyboard('{Tab}');

		expect(iriInputOf(header())?.value).toBe('long:Tree');
	});

	it('offers Show more under a long description, which shows it whole without expanding the header', async () => {
		renderHeader({ description: 'An upper ontology that is kept small. '.repeat(20) });
		await waitForVersion();

		const text = () => header().querySelector<HTMLElement>('.document-header-description-text')!;
		const cutHeight = text().getBoundingClientRect().height;

		expect(text().scrollHeight).toBeGreaterThan(text().clientHeight);

		await userEvent.click(await within(header()).findByRole('button', { name: 'Show more' }));

		expect(text().getBoundingClientRect().height).toBeGreaterThan(cutHeight);
		expect(text().scrollHeight).toBeLessThanOrEqual(text().clientHeight);
		expect(header().querySelector('article')?.classList.contains('is-expanded')).toBe(false);
		expect(within(header()).getByRole('button', { name: 'Show less' }).getBoundingClientRect().top).toBeGreaterThanOrEqual(text().getBoundingClientRect().bottom);

		await userEvent.click(within(header()).getByRole('button', { name: 'Show less' }));

		expect(text().getBoundingClientRect().height).toBe(cutHeight);
	});

	it('keeps a trailing hash at the end of an IRI that cannot be renamed', async () => {
		const subject = RdfDataFactory.namedNode('http://www.w3.org/2000/01/rdf-schema#');

		renderHeader({ documentResource: { ...HEADER, subject, prefixedName: undefined, localPart: undefined } });
		await expandHeader();

		const text = header().querySelector<HTMLElement>('.resource-card-iri-text')!;
		const range = document.createRange();

		range.setStart(text.firstChild!.firstChild!, 0);
		range.setEnd(text.firstChild!.firstChild!, 1);

		const first = range.getBoundingClientRect();

		range.setStart(text.firstChild!.firstChild!, subject.value.length - 1);
		range.setEnd(text.firstChild!.firstChild!, subject.value.length);

		expect(text.textContent).toBe(subject.value);
		expect(range.getBoundingClientRect().left).toBeGreaterThan(first.left);
	});

	it('offers no Show more under a description that fits', async () => {
		renderHeader();
		await waitForVersion();

		expect(within(header()).queryByRole('button', { name: 'Show more' })).toBeNull();
	});

	it('titles a document no resource describes by its file name, with the tools and the menu of the form', async () => {
		const { onHideInferred } = renderHeader({ documentResource: null });

		expect(within(header()).getByRole('heading', { name: 'gist.ttl' })).toBeTruthy();
		expect(within(header()).getByRole('button', { name: 'Language: English' })).toBeTruthy();

		await userEvent.click(within(header()).getByRole('button', { name: 'More actions' }));
		await userEvent.click(screen.getByText('Hide Inferred Statements'));

		expect(onHideInferred).toHaveBeenCalledOnce();
	});

	it('expands a document no resource describes into the card of a new resource, written at its start once its type is chosen, which stays the card of the header', async () => {
		const { host, describeDocument } = renderHeader({ documentResource: null });

		await userEvent.click(within(header()).getByRole('button', { name: 'Expand gist.ttl' }));

		const input = within(header()).getByLabelText('New value');

		await waitFor(() => expect(document.activeElement).toBe(input));

		expect(header().querySelector('.resource-card-title-bar > .resource-card-iri')?.textContent).toBe('http://example.org');
		expect(host.submitted).toEqual([]);

		await userEvent.keyboard('owl:Ontology{Enter}');

		expect(host.submitted[0].operations).toEqual([{ op: 'addResource', subject: RdfDataFactory.namedNode('http://example.org'), types: [RdfDataFactory.namedNode(`${OWL_NAMESPACE}Ontology`)], before: ACCOUNT.subject }]);

		const card = header().querySelector('article');

		await act(async () => host.settle({ ok: true, version: 2 }));
		await describeDocument({ ...HEADER, subject: RdfDataFactory.namedNode('http://example.org') });

		expect(header().querySelector('article')).toBe(card);
		expect(card?.className).toBe('resource-card is-document-header is-expanded');
	});

	it('gives up the new resource on Escape, writing nothing, and puts the focus into its type row again as it is expanded again', async () => {
		const { host } = renderHeader({ documentResource: null });
		const card = header().querySelector('article');

		await userEvent.click(within(header()).getByRole('button', { name: 'Expand gist.ttl' }));
		await waitFor(() => expect(document.activeElement).toBe(within(header()).getByLabelText('New value')));
		await userEvent.keyboard('{Escape}');

		expect(within(header()).queryByLabelText('New value')).toBeNull();
		expect(header().querySelector('.resource-card-iri')).toBeNull();
		expect(host.submitted).toEqual([]);

		await userEvent.click(within(header()).getByRole('button', { name: 'Expand gist.ttl' }));
		await waitFor(() => expect(document.activeElement).toBe(within(header()).getByLabelText('New value')));

		expect(header().querySelector('article')).toBe(card);
	});

	it('is the card of the header in the state of a draft, whose menu offers nothing about a resource the document does not describe, but expands it', async () => {
		renderHeader({ documentResource: null });

		expect(header().querySelector('article')?.className).toBe('resource-card is-document-header is-draft');
		expect(header().querySelector('.type-tile')).toBeNull();

		await userEvent.click(within(header()).getByRole('button', { name: 'More actions' }));

		expect(screen.queryByText('Copy IRI')).toBeNull();
		expect(screen.queryByText('Remove')).toBeNull();
		expect(screen.getByText('Expand').closest('button')?.disabled).toBe(false);
	});

	it('offers no chevron for a read-only document no resource describes', () => {
		renderHeader({ documentResource: null, readOnly: true });

		expect(within(header()).queryByRole('button', { name: 'Expand gist.ttl' })).toBeNull();
	});
});
