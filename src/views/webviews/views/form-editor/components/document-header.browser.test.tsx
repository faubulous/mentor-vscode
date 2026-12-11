import { useState } from 'react';
import { NamedNode } from '@rdfjs/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { createEditingHostStub, EditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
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

/**
 * Pin a property in the workspace.
 * @param iri The IRI of the predicate.
 * @returns The pin.
 */
const pin = (iri: string) => ({ predicate: RdfDataFactory.namedNode(iri), scope: 'workspace' as const });

const HEADER = createResourceListItem('gist', {
	subject: TEST_SUBJECT,
	label: 'gist',
	localPart: 'Tree',
	types: createTypePills('Ontology'),
	pins: [pin(RDFS_LABEL), pin(`${DC}description`), pin(`${DC}creator`), pin('http://www.w3.org/2002/07/owl#versionInfo')]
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
	const documentResource = options.documentResource === null ? undefined : options.documentResource ?? HEADER;
	const languages = options.languages === null ? undefined : options.languages ?? LANGUAGES;
	const host: EditingHostStub = createEditingHostStub();
	const editing = new EditingController(host);
	const dataService = createResourceDataServiceStub([bodyWith(description)]);
	const onToggleAllCards = vi.fn();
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
								tools={{ languages, allCardsExpanded: false, onToggleAllCards, oneLine, onToggleOneLine: () => setOneLine(!oneLine) }}
								formMenuItems={[{ label: 'Hide Inferred Statements', onSelect: onHideInferred }]}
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

	return { host, onToggleAllCards, onHideInferred, describeDocument };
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
	it('lines up its type, title and pinned properties with the content of the cards at the edge of the column, its chevron with theirs in the margin, and shows no IRI while collapsed', async () => {
		renderHeader();
		await waitForVersion();

		const card = document.querySelector<HTMLElement>('.form-block .resource-card')!;
		const column = document.querySelector('.form-editor-content')!;
		const edge = column.getBoundingClientRect().left + parseFloat(getComputedStyle(column).paddingLeft);

		expect(header().querySelector('.resource-card-iri')).toBeNull();
		expect(Math.abs(card.querySelector('.resource-card-types')!.getBoundingClientRect().left - edge)).toBeLessThanOrEqual(1);

		for (const selector of ['.resource-card-types', '.pinned-properties-list']) {
			expect(Math.abs(leftOf(selector) - edge), selector).toBeLessThanOrEqual(1);
		}

		expect(Math.abs(textLeftOf('.document-header-title-field') - edge)).toBeLessThanOrEqual(2);

		expect(leftOf('.resource-card-chevron')).toBeLessThan(edge);
		expect(leftOf('.resource-card-chevron')).toBe(card.querySelector('.resource-card-chevron')!.getBoundingClientRect().left);
	});

	it('shows its IRI in the title bar in place of its types while expanded, and no title: its rows follow the title bar, the label titling them', async () => {
		renderHeader();
		await waitForVersion();
		await expandHeader();
		await waitFor(() => expect(header().querySelector('.statement-line')).not.toBeNull());

		expect(header().querySelector('.resource-card-types .value-pill')).toBeNull();
		expect(header().querySelector('.document-header-title')).toBeNull();
		await waitFor(() => expect(iriInputOf(header())?.value).toBe(HEADER.prefixedName));
		expect(header().querySelector('.resource-card-title-bar .resource-card-iri')).not.toBeNull();

		const input = iriInputOf(header())!;
		const textLeft = input.getBoundingClientRect().left + parseFloat(getComputedStyle(input).paddingLeft);

		expect(Math.abs(textLeft - leftOf('.statement-line .statement-predicate'))).toBeLessThanOrEqual(2);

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

	it('expands at the row of the version when the version is clicked, the pinned properties giving way to the rows', async () => {
		renderHeader();
		await waitForVersion();

		expect(header().querySelector('.pinned-properties-list')).not.toBeNull();

		await userEvent.click(header().querySelector<HTMLElement>('.document-header-version')!);
		await expectFocusInRowOf('13.0.0');

		expect(header().querySelector('.pinned-properties-list')).toBeNull();
		expect(Math.abs(leftOf('.statement-line .statement-predicate') - leftOf('.resource-card-types'))).toBeLessThanOrEqual(1);
	});

	it('expands at the row of a pinned property when it is clicked', async () => {
		renderHeader();
		await waitForVersion();

		await userEvent.click(within(header()).getByRole('button', { name: /^dcterms:creator/ }));
		await expectFocusInRowOf('Semantic Arts');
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

		await userEvent.click(header().querySelector<HTMLElement>('.pinned-property.is-description .pinned-property-values')!);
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

		await userEvent.click(within(header()).getByRole('button', { name: 'Show one line per resource' }));

		const titleBar = card().querySelector<HTMLElement>('.resource-card-title-bar')!;
		const label = within(titleBar).getByText('Account');
		const description = within(titleBar).getByText('A record of what is owed');

		expect(card().classList.contains('is-one-line')).toBe(true);
		expect(card().getBoundingClientRect().height).toBe(titleBar.getBoundingClientRect().height + 2);
		expect(description.getBoundingClientRect().left).toBeGreaterThan(label.getBoundingClientRect().right);
		expect(getComputedStyle(description).color).not.toBe(getComputedStyle(label).color);
		expect(within(titleBar).getByTitle('2 usages')).toBeTruthy();

		await userEvent.click(within(header()).getByRole('button', { name: 'Show cards' }));

		expect(card().classList.contains('is-one-line')).toBe(false);
		expect(document.querySelector('.resource-card-description')).toBeNull();
	});

	it('expands every card from its tool, and offers the toggles of the form after the actions of the resource in its menu', async () => {
		const { onToggleAllCards, onHideInferred } = renderHeader();

		await userEvent.click(within(header()).getByRole('button', { name: 'Expand all cards' }));

		expect(onToggleAllCards).toHaveBeenCalledOnce();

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

		const values = () => header().querySelector<HTMLElement>('.pinned-property.is-description > .pinned-property-values')!;
		const cutHeight = values().getBoundingClientRect().height;

		await userEvent.click(await within(header()).findByRole('button', { name: 'Show more' }));

		expect(values().getBoundingClientRect().height).toBeGreaterThan(cutHeight);
		expect(header().querySelector('.pinned-properties-list')).not.toBeNull();
		expect(within(header()).getByRole('button', { name: 'Show less' }).getBoundingClientRect().top).toBeLessThan(within(header()).getByRole('button', { name: /^dcterms:creator/ }).getBoundingClientRect().top);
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

		expect(header().querySelector('.resource-card-types > .resource-card-iri')?.textContent).toBe('http://example.org');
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
		expect(header().querySelector('.resource-card-types')?.childElementCount).toBe(0);

		await userEvent.click(within(header()).getByRole('button', { name: 'More actions' }));

		expect(screen.queryByText('Copy IRI')).toBeNull();
		expect(screen.getByText('Remove resource').closest('button')?.disabled).toBe(true);
		expect(screen.getByText('Expand').closest('button')?.disabled).toBe(false);
	});

	it('offers no chevron for a read-only document no resource describes', () => {
		renderHeader({ documentResource: null, readOnly: true });

		expect(within(header()).queryByRole('button', { name: 'Expand gist.ttl' })).toBeNull();
	});
});
