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

const ACCOUNT = createResourceListItem('Account', { types: createTypePills('Class') });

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

	/**
	 * The header and a card, the header holding whether it is expanded.
	 */
	function Harness(): React.JSX.Element {
		const [expanded, setExpanded] = useState(false);
		const draft = useDocumentHeaderDraft(documentResource?.subject as NamedNode | undefined, () => setExpanded(true));

		return (
			<div className="form-editor" style={{ width: 1000, height: 'auto', overflow: 'visible' }}>
				<FormEditorContext.Provider value={{ readOnly, editing: readOnly ? undefined : editing, namespaces: [{ prefix: 'owl', iri: OWL_NAMESPACE }], languageTags: languages?.languageTags ?? {}, resources: [ACCOUNT], onRenameResource: vi.fn(), labelPredicates: [RdfDataFactory.namedNode(RDFS_LABEL)], descriptionPredicates: [RdfDataFactory.namedNode(`${DC}description`)] }}>
					<div className="form-editor-scroll" style={{ overflow: 'visible' }}>
						<div className="form-editor-content">
							<DocumentHeader
								fileName="gist.ttl"
								documentResource={documentResource}
								dataService={dataService}
								expanded={expanded}
								onToggle={() => setExpanded(!expanded)}
								draft={draft}
								tools={{ languages, allCardsExpanded: false, onToggleAllCards }}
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

	return { host, onToggleAllCards, onHideInferred };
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

afterEach(() => {
	cleanup();
});

describe('DocumentHeader, in a real browser', () => {
	it('lines up its type, title, pinned properties and IRI with the cards, the chevron in the margin', async () => {
		renderHeader();
		await waitForVersion();

		const edge = document.querySelector('.form-block .resource-card')!.getBoundingClientRect().left;

		for (const selector of ['.resource-card-types', '.pinned-properties-list', '.document-header-iri']) {
			expect(Math.abs(leftOf(selector) - edge), selector).toBeLessThanOrEqual(1);
		}

		expect(Math.abs(textLeftOf('.document-header-title-field') - edge)).toBeLessThanOrEqual(2);

		expect(leftOf('.resource-card-chevron')).toBeLessThan(edge);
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

	it('writes a new title on Enter, as a new text of the label in its language', async () => {
		const { host } = renderHeader();
		await waitForVersion();

		await userEvent.click(header().querySelector<HTMLElement>('.document-header-title-field')!);
		await waitFor(() => expect(document.activeElement?.closest('.document-header-title-field.is-editing')).not.toBeNull());

		await userEvent.keyboard('{Control>}a{/Control}Gist Ontology{Enter}');

		expect(host.submitted).toHaveLength(1);
		expect(host.submitted[0].operations).toEqual([expect.objectContaining({ op: 'setValues', predicate: RDFS_LABEL, values: [{ kind: 'term', term: RdfDataFactory.literal('Gist Ontology', 'en') }] })]);
		expect(header().querySelector('.is-editing')).toBeNull();
	});

	it('gives up a new title on Escape, and writes it when the field is left', async () => {
		const { host } = renderHeader();
		await waitForVersion();

		const title = () => header().querySelector<HTMLElement>('.document-header-title-field')!;

		await userEvent.click(title());
		await waitFor(() => expect(document.activeElement?.closest('.is-editing')).not.toBeNull());
		await userEvent.keyboard('{Control>}a{/Control}Other{Escape}');

		expect(host.submitted).toHaveLength(0);
		expect(title().textContent).toBe('gist');

		await userEvent.click(title());
		await waitFor(() => expect(document.activeElement?.closest('.is-editing')).not.toBeNull());
		await userEvent.keyboard('{Control>}a{/Control}Other');
		await userEvent.click(header().querySelector<HTMLElement>('.document-header-iri')!);

		expect(host.submitted).toHaveLength(1);
	});

	it('does not edit the title of a read-only document', async () => {
		renderHeader({ readOnly: true });
		await waitForVersion();

		await userEvent.click(header().querySelector<HTMLElement>('.document-header-title-field')!);

		expect(header().querySelector('.is-editing')).toBeNull();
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

	it('shows the whole IRI in its field, the copy button right after it', async () => {
		renderHeader();

		const field = header().querySelector<HTMLElement>('.resource-card-iri-field')!;
		const copy = within(header()).getByRole('button', { name: 'Copy IRI', hidden: true });

		await waitFor(() => expect(field.shadowRoot?.querySelector('input')?.value).toBe(TEST_SUBJECT.value));

		const input = field.shadowRoot!.querySelector('input')!;

		expect(input.scrollWidth).toBeLessThanOrEqual(input.clientWidth);
		expect(copy.getBoundingClientRect().left - field.getBoundingClientRect().right).toBeLessThan(12);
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

		renderHeader({ documentResource: { ...HEADER, subject, localPart: undefined } });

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

	it('copies the IRI of the resource', async () => {
		const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

		renderHeader();

		await act(async () => within(header()).getByRole('button', { name: 'Copy IRI' }).click());

		expect(writeText).toHaveBeenCalledWith(TEST_SUBJECT.value);
		writeText.mockRestore();
	});

	it('titles a document no resource describes by its file name, with the tools and the menu of the form', async () => {
		const { onHideInferred } = renderHeader({ documentResource: null });

		expect(within(header()).getByRole('heading', { name: 'gist.ttl' })).toBeTruthy();
		expect(within(header()).getByRole('button', { name: 'Language: English' })).toBeTruthy();

		await userEvent.click(within(header()).getByRole('button', { name: 'More actions' }));
		await userEvent.click(screen.getByText('Hide Inferred Statements'));

		expect(onHideInferred).toHaveBeenCalledOnce();
	});

	it('expands a document no resource describes into a new resource, written at its start once its type is chosen', async () => {
		const { host } = renderHeader({ documentResource: null });

		await userEvent.click(within(header()).getByRole('button', { name: 'Expand gist.ttl' }));

		const input = within(header()).getByLabelText('New value');

		await waitFor(() => expect(document.activeElement).toBe(input));

		expect(header().querySelector('.document-header-iri')?.textContent).toBe('http://example.org');
		expect(host.submitted).toEqual([]);

		await userEvent.keyboard('owl:Ontology{Enter}');

		expect(host.submitted[0].operations).toEqual([{ op: 'addResource', subject: RdfDataFactory.namedNode('http://example.org'), types: [RdfDataFactory.namedNode(`${OWL_NAMESPACE}Ontology`)], before: ACCOUNT.subject }]);

		await act(async () => host.settle({ ok: true, version: 2 }));

		expect(within(header()).getByRole('button', { name: 'Expand gist.ttl' })).toBeTruthy();
		expect(within(header()).queryByLabelText('New value')).toBeNull();
	});

	it('gives up the new resource on Escape, writing nothing', async () => {
		const { host } = renderHeader({ documentResource: null });

		await userEvent.click(within(header()).getByRole('button', { name: 'Expand gist.ttl' }));
		await waitFor(() => expect(document.activeElement).toBe(within(header()).getByLabelText('New value')));
		await userEvent.keyboard('{Escape}');

		expect(within(header()).queryByLabelText('New value')).toBeNull();
		expect(host.submitted).toEqual([]);
	});

	it('offers no chevron for a read-only document no resource describes', () => {
		renderHeader({ documentResource: null, readOnly: true });

		expect(within(header()).queryByRole('button', { name: 'Expand gist.ttl' })).toBeNull();
	});
});
