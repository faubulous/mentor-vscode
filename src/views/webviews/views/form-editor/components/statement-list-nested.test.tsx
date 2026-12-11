// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RDF, RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { TEST_NAMESPACES, TEST_SUBJECT, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { createTermSearchStub } from '@src/utilities/mocks/term-search-fixtures';
import { chooseContextMenuItem, renderWebview, runCommand, typeInto } from '@src/utilities/mocks/webview-test-utils';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ResourceCardBodyData, TermData } from '../form-editor-model';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { StatementList } from './statement-list';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

const NODE = RdfDataFactory.blankNode('b1');

/**
 * The blank node value of the card, which shows the node in a nested card.
 */
const NODE_VIEW: TermData = { term: NODE, editable: true, nested: { term: NODE, propertyCount: 2 } };

/**
 * The card: a label and a comment, the comment holding a blank node.
 */
const CARD_BODY = withAnchors(createTestCardBody([
	createProperty('rdfs:label', [createLiteralView('Tree')]),
	createProperty('rdfs:comment', [createLiteralView('A plant'), NODE_VIEW])
]));

/**
 * The blank node: a label and a comment of its own.
 */
const NODE_CARD_BODY: ResourceCardBodyData = withAnchors({
	subject: NODE,
	predicates: [
		createProperty('rdfs:label', [createLiteralView('Leaf')]),
		createProperty('rdfs:comment', [createLiteralView('Green')])
	]
});

/**
 * Render the card, edited, with the statements about its blank node at hand, and expand the nested card
 * of the node, which starts collapsed, unless told otherwise.
 * @param nodeCardBody The statements about the blank node.
 * @param expand Whether to expand the nested card.
 */
async function renderCard(nodeCardBody: ResourceCardBodyData = NODE_CARD_BODY, expand = true) {
	const host = createEditingHostStub();
	const editing = new EditingController(host);
	const dataService = createResourceDataServiceStub([CARD_BODY, nodeCardBody]);
	// The host tells that rdfs:seeAlso takes resources, as it knows it to.
	const termSearch = createTermSearchStub({}, [], { [RDFS.seeAlso]: { type: 'resource', source: 'propertyType' } });
	const context: FormEditorContextValue = { readOnly: false, editing, termSearch, namespaces: NAMESPACES, languageTags: {}, resources: [] };

	renderWebview(
		<FormEditorContext.Provider value={context}>
			<StatementList cardBody={CARD_BODY} stale={false} dataService={dataService} depth={0} visited={[CARD_BODY.subject]} />
		</FormEditorContext.Provider>
	);

	if (expand) {
		await userEvent.click(within(nestedCard()).getByRole('button', { name: 'Expand' }));
	}

	return { host, editing };
}

/**
 * The items of the context menu of the nested card, which a right-click on its header opens; the
 * menu stays open.
 * @returns The names of the items.
 */
async function openNestedMenu(): Promise<string[]> {
	await act(async () => fireEvent.contextMenu(within(nestedCard()).getByRole('group', { name: 'Type' })));

	return within(document.querySelector<HTMLElement>('.form-menu[aria-label="Actions for the node"]')!).getAllByRole('menuitem', { hidden: true }).map(item => item.querySelector('.form-menu-label')!.textContent!);
}

/**
 * Choose an item of the context menu of the nested card.
 * @param item The name of the item.
 */
async function pick(item: string): Promise<void> {
	await openNestedMenu();
	await act(async () => {
		fireEvent.click(within(document.querySelector<HTMLElement>('.form-menu[aria-label="Actions for the node"]')!).getByRole('menuitem', { name: item, hidden: true }));
	});
}

/**
 * Choose an item of the menu of a row, opened by a right-click on it.
 * @param row The row.
 * @param item The name of the item.
 */
async function pickRowItem(row: HTMLElement, item: string): Promise<void> {
	await chooseContextMenuItem(row, item);
}

/**
 * Open an empty row for a new property from the Add property row that ends the nested card, by
 * the key of an insert.
 */
async function addNestedProperty(): Promise<void> {
	await runCommand('insertBelow', within(nestedCard()).getByLabelText('Add property'));
}

/**
 * The nested card of the blank node.
 */
function nestedCard(): HTMLElement {
	return document.querySelector<HTMLElement>('.resource-card.is-nested')!;
}

/**
 * The row of a predicate in the nested card of the blank node.
 */
function nestedRowOf(label: string): HTMLElement {
	return nestedCard().querySelector<HTMLElement>(`.statement-line[aria-label="${label}"]`)!;
}

/**
 * The row of a predicate of the card itself.
 */
function cardRowOf(label: string): HTMLElement {
	return Array.from(document.querySelectorAll<HTMLElement>(`.statement-line[aria-label="${label}"]`)).find(row => !nestedCard().contains(row))!;
}

/**
 * Move the focus out of a field to nowhere, as tabbing away from the card does.
 */
async function leave(field: HTMLElement): Promise<void> {
	await act(async () => {
		fireEvent.focusOut(field, { relatedTarget: null });
	});
}

describe('StatementList, with a blank node', () => {
	it('edits the rows of the blank node, writing them with the node as the subject', async () => {
		const { host } = await renderCard();
		const field = within(nestedRowOf('rdfs:label')).getByLabelText('Value 1');

		typeInto(field, 'Twig');
		await leave(field);

		expect(host.submitted.map(record => record.operations)).toEqual([[{
			op: 'setValues',
			subject: NODE,
			predicate: RDFS.label,
			values: [{ kind: 'term', term: RdfDataFactory.literal('Twig') }]
		}]]);
	});

	it('leaves the row holding the nested card alone for Escape and Enter pressed in the card', async () => {
		const { host } = await renderCard();
		const outer = within(cardRowOf('rdfs:comment')).getAllByLabelText('Value 1').find(field => !nestedCard().contains(field))!;
		const inner = within(nestedRowOf('rdfs:comment')).getByLabelText('Value 1');

		typeInto(outer, 'A tree');
		fireEvent.keyDown(inner, { key: 'Escape' });
		fireEvent.keyDown(inner, { key: 'Enter' });

		expect((outer as HTMLInputElement).value).toBe('A tree');
		expect(host.submitted).toEqual([]);
	});

	it('removes a row of the blank node with Remove of the menu of the row', async () => {
		const { host } = await renderCard();

		await pickRowItem(nestedRowOf('rdfs:label'), 'Remove');

		expect(host.submitted.map(record => record.operations)).toEqual([[{ op: 'setValues', subject: NODE, predicate: RDFS.label, values: [] }]]);
	});

	it('removes the row the focus is in by its command', async () => {
		const { host } = await renderCard();

		await runCommand('remove', within(nestedRowOf('rdfs:comment')).getByLabelText('Value 1'));

		expect(host.submitted.map(record => record.operations)).toEqual([[{ op: 'setValues', subject: NODE, predicate: RDFS.comment, values: [] }]]);
	});

	it('removes the blank node by the command of removal in the header of its card', async () => {
		const { host } = await renderCard();

		await runCommand('remove', within(nestedCard()).getByRole('group', { name: 'Type' }));

		expect(host.submitted.map(record => record.operations)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.comment, values: [{ kind: 'existing', anchor: 120 }] }]]);
	});

	it('removes a row of the card itself with Remove of the menu of the row', async () => {
		const { host } = await renderCard();

		await pickRowItem(cardRowOf('rdfs:label'), 'Remove');

		expect(host.submitted.map(record => record.operations)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [] }]]);
	});

	it('opens a row for a new property of the blank node with the Add property row of its card, and closes it when it is left empty', async () => {
		await renderCard();

		expect(within(nestedCard()).queryByRole('group', { name: 'New statement' })).toBeNull();

		await addNestedProperty();

		const row = within(nestedCard()).getByRole('group', { name: 'New statement' });

		await leave(within(row).getByLabelText('Predicate'));

		expect(within(nestedCard()).queryByRole('group', { name: 'New statement' })).toBeNull();
		expect(screen.queryByRole('group', { name: 'New statement' })).toBeNull();
	});

	it('writes a new property of the blank node typed into the row Add property opened', async () => {
		const { host } = await renderCard();

		await addNestedProperty();

		const row = within(nestedCard()).getByRole('group', { name: 'New statement' });

		typeInto(within(row).getByLabelText('Predicate'), 'rdfs:seeAlso');
		fireEvent.focusOut(within(row).getByLabelText('Predicate'), { relatedTarget: within(row).getByLabelText('New value') });
		// The answer of the host about the range of the predicate arrives.
		await act(async () => { });
		typeInto(within(row).getByLabelText('New value'), 'ex:Leaf');
		await leave(within(row).getByLabelText('New value'));

		expect(host.submitted.map(record => record.operations)).toEqual([[{
			op: 'setValues',
			subject: NODE,
			predicate: RDFS.seeAlso,
			values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${TEST_NAMESPACES.ex}Leaf`) }]
		}]]);
	});

	it('leads the nested card with its type, collapsed at first to the type alone, without its predicate or the other properties, with a chevron that expands it', async () => {
		const typed: ResourceCardBodyData = withAnchors({ subject: NODE, predicates: [...NODE_CARD_BODY.predicates, createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')])] });

		await renderCard(typed, false);

		const header = within(nestedCard()).getByRole('group', { name: 'Type' });

		expect(nestedCard().querySelector('.statement-line')).toBe(header);
		expect(header.querySelector('.statement-predicate')).toBeNull();
		expect(within(header).getByText('Restriction')).toBeTruthy();
		// Collapsed, the types only read: no input, and no button that removes one.
		expect(within(header).queryByLabelText('New value')).toBeNull();
		expect(within(header).queryByLabelText('Remove Restriction')).toBeNull();
		expect(within(nestedCard()).queryByRole('group', { name: 'rdfs:label' })).toBeNull();
		expect(within(nestedCard()).queryByLabelText('Add property')).toBeNull();
		expect(header.querySelector('.nested-card-summary')).toBeNull();

		await userEvent.click(within(header).getByRole('button', { name: 'Expand' }));

		expect(within(nestedCard()).getByRole('group', { name: 'rdfs:label' })).toBeTruthy();
		expect(within(nestedCard()).getByLabelText('Add property')).toBeTruthy();
		// Expanded, the header names its predicate, type, as the other rows do.
		expect(header.querySelector('.statement-predicate')?.textContent).toBe('type');

		await userEvent.click(within(header).getByRole('button', { name: 'Collapse' }));

		expect(within(nestedCard()).queryByRole('group', { name: 'rdfs:label' })).toBeNull();
	});

	it('opens a collapsed nested card by a click anywhere on its line, and closes it by a click on its gutter, the focus on its chevron each time', async () => {
		const typed: ResourceCardBodyData = withAnchors({ subject: NODE, predicates: [...NODE_CARD_BODY.predicates, createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')])] });

		await renderCard(typed, false);

		expect(nestedCard().querySelector('.nested-card-gutter')).toBeNull();

		await userEvent.click(within(nestedCard()).getByText('Restriction'));

		expect(nestedCard().classList.contains('is-open')).toBe(true);
		expect(document.activeElement).toBe(within(nestedCard()).getAllByRole('button', { name: 'Collapse' })[0]);

		await userEvent.click(nestedCard().querySelector<HTMLElement>('.nested-card-gutter')!);

		expect(nestedCard().classList.contains('is-open')).toBe(false);
		expect(within(nestedCard()).queryByRole('group', { name: 'rdfs:label' })).toBeNull();
		expect(document.activeElement).toBe(within(nestedCard()).getByRole('button', { name: 'Expand' }));
	});

	it('offers the input of the type of an untyped node at once, without a link or a hint, and writes the type typed into it', async () => {
		const { host } = await renderCard();
		const header = within(nestedCard()).getByRole('group', { name: 'Type' });

		expect(within(header).queryByRole('button', { name: 'Choose type' })).toBeNull();

		const input = within(header).getByLabelText('New value');

		expect(input.getAttribute('placeholder')).toBe('');

		typeInto(input, 'ex:Leaf');
		await leave(input);

		expect(host.submitted.map(record => record.operations)).toEqual([[{
			op: 'setValues',
			subject: NODE,
			predicate: RDF.type,
			values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${TEST_NAMESPACES.ex}Leaf`) }]
		}]]);
	});

	it('offers to collapse and remove the blank node in the menu of its card, which has no button of its own', async () => {
		await renderCard();

		expect(within(nestedCard()).queryByRole('button', { name: 'More actions' })).toBeNull();
		expect(await openNestedMenu()).toEqual(['Collapse', 'Remove']);
	});

	it('removes the blank node from the menu of its card, writing the row at once', async () => {
		const { host } = await renderCard();

		await pick('Remove');

		expect(host.submitted.map(record => record.operations)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.comment, values: [{ kind: 'existing', anchor: 120 }] }]]);
	});

	it('opens the menu of what is innermost under a right-click: a literal, its text included, a row or the header of the card', async () => {
		await renderCard();

		const openMenus = (): (string | null)[] => Array.from(document.querySelectorAll('.form-menu')).map(menu => menu.getAttribute('aria-label'));

		await act(async () => fireEvent.contextMenu(within(nestedRowOf('rdfs:label')).getByLabelText('Value 1')));

		expect(openMenus()).toEqual(['Actions for Value 1']);

		await act(async () => fireEvent.contextMenu(nestedRowOf('rdfs:label')));

		expect(openMenus()).toEqual(['Actions for rdfs:label']);

		await act(async () => fireEvent.contextMenu(within(nestedCard()).getByRole('group', { name: 'Type' })));

		expect(openMenus()).toEqual(['Actions for the node']);
	});
});

describe('StatementList, with several blank nodes in a row', () => {
	const FIRST = RdfDataFactory.blankNode('n1');
	const SECOND = RdfDataFactory.blankNode('n2');

	/**
	 * Render a card whose row holds two blank nodes, edited.
	 * @returns The recording host and the anchors of the two nodes.
	 */
	function renderTwoNodes() {
		const host = createEditingHostStub();
		const cardBody = withAnchors(createTestCardBody([
			createProperty('rdfs:seeAlso', [FIRST, SECOND].map(node => ({ term: node, editable: true, nested: { term: node, propertyCount: 1 } })))
		]));
		const nodes = [FIRST, SECOND].map(node => withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView(node.value)])] }));

		renderWebview(
			<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(host), namespaces: NAMESPACES, languageTags: {}, resources: [] }}>
				<StatementList cardBody={cardBody} stale={false} dataService={createResourceDataServiceStub([cardBody, ...nodes])} depth={0} visited={[cardBody.subject]} />
			</FormEditorContext.Provider>
		);

		return { host, anchors: cardBody.predicates[0].values.map(value => value.anchor!) };
	}

	/**
	 * The header of the nested card of a node.
	 * @param index The index of the node.
	 * @returns The header.
	 */
	function headerOf(index: number): HTMLElement {
		return within(document.querySelectorAll<HTMLElement>('.resource-card.is-nested')[index]).getByRole('group', { name: 'Type' });
	}

	it('moves each nested card among the values of the row by the line of its type, and by its type label once expanded, in place of a grip', async () => {
		renderTwoNodes();

		expect([0, 1].map(index => headerOf(index).querySelector('.statement-cells')?.getAttribute('draggable'))).toEqual(['true', 'true']);
		expect(screen.queryAllByRole('button', { name: /^Move value / })).toHaveLength(0);

		await userEvent.click(within(headerOf(0)).getByRole('button', { name: 'Expand' }));

		expect(headerOf(0).querySelector('.statement-cells')?.getAttribute('draggable')).toBeNull();
		expect(headerOf(0).querySelector('.statement-predicate')?.getAttribute('draggable')).toBe('true');
	});

	it('moves a nested card down by its command in its header, as a move of its value in the document', async () => {
		const { host, anchors } = renderTwoNodes();

		await runCommand('moveDown', headerOf(0));

		expect(host.submitted[0].operations).toEqual([{ op: 'moveValue', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, anchor: anchors[0], target: anchors[1], placement: 'after' }]);
	});

	it('moves a nested card up by its command in its header', async () => {
		const { host, anchors } = renderTwoNodes();

		await runCommand('moveUp', headerOf(1));

		expect(host.submitted[0].operations[0]).toEqual({ op: 'moveValue', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, anchor: anchors[1], target: anchors[0], placement: 'before' });
	});
});
