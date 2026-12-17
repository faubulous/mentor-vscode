// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RDF, RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { TEST_NAMESPACES, TEST_SUBJECT, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { createTermSearchStub } from '@src/utilities/mocks/term-search-fixtures';
import { applyValueText, chooseContextMenuItem, renderWebview, runCommand, typeInto, typeValueText } from '@src/utilities/mocks/webview-test-utils';
import { ClassExpressionServiceStub } from '@src/utilities/mocks/class-expression-service-stub';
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
	const context: FormEditorContextValue = { readOnly: false, editing, termSearch, namespaces: NAMESPACES, languageTags: {}, resources: [], classExpressions: ClassExpressionServiceStub.of(CARD_BODY, nodeCardBody) };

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
 * The items of the context menu of the nested card, which a right-click on its title bar opens; the
 * menu stays open.
 * @returns The names of the items.
 */
async function openNestedMenu(): Promise<string[]> {
	await act(async () => fireEvent.contextMenu(titleBarOf(nestedCard())));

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
 * The title bar of a nested card.
 * @param card The nested card.
 * @returns The title bar.
 */
function titleBarOf(card: HTMLElement): HTMLElement {
	return card.querySelector<HTMLElement>(':scope > .nested-card-title-bar')!;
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

	it('goes into the nested card by Enter on its expander, opening it and putting the focus into the first field of its values, and leaves it for its expander by Escape there, and for the card around it by Escape on the expander', async () => {
		await renderCard(NODE_CARD_BODY, false);

		const expander = within(nestedCard()).getByRole('button', { name: 'Expand' });

		expander.focus();
		await act(async () => {
			fireEvent.keyDown(expander, { key: 'Enter' });
		});

		const field = document.activeElement as HTMLElement;

		expect(nestedCard().contains(field)).toBe(true);
		expect(field.closest('.statement-values')).not.toBeNull();

		fireEvent.keyDown(field, { key: 'Escape' });

		expect(document.activeElement).toBe(within(nestedCard()).getByRole('button', { name: 'Collapse' }));

		fireEvent.keyDown(document.activeElement!, { key: 'Escape' });

		expect(document.activeElement).toBe(cardRowOf('rdfs:comment'));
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

	it('removes the blank node by the command of removal in the title bar of its card', async () => {
		const { host } = await renderCard();

		await runCommand('remove', within(titleBarOf(nestedCard())).getByRole('button', { name: 'Collapse' }));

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
		fireEvent.focusOut(within(row).getByLabelText('Predicate'), { relatedTarget: within(row).getByLabelText('Values') });
		// The answer of the host about the range of the predicate arrives.
		await act(async () => { });
		await typeValueText(within(row).getByLabelText('Values'), 'ex:Leaf');
		await applyValueText(within(row).getByLabelText('Values'));
		await leave(within(row).getByLabelText('Values'));

		expect(host.submitted.map(record => record.operations)).toEqual([[{
			op: 'setValues',
			subject: NODE,
			predicate: RDFS.seeAlso,
			values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${TEST_NAMESPACES.ex}Leaf`) }]
		}]]);
	});

	it('leads the nested card with a title bar of the id of the node and the expander at its end, which is all of it while collapsed, and the row of its types once expanded', async () => {
		const typed: ResourceCardBodyData = withAnchors({ subject: NODE, predicates: [...NODE_CARD_BODY.predicates, createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')])] });

		await renderCard(typed, false);

		const titleBar = titleBarOf(nestedCard());

		expect(Array.from(titleBar.children).map(child => child.className.split(' ')[0])).toEqual(['type-icon', 'nested-card-name', 'icon-button']);
		expect(titleBar.querySelector('.nested-card-name')?.textContent).toBe('_:b1');
		expect(titleBar.querySelector('.card-expander vscode-icon')?.getAttribute('name')).toBe('chevron-down');
		expect(nestedCard().querySelector('.statement-line')).toBeNull();
		expect(within(nestedCard()).queryByText('Restriction')).toBeNull();
		expect(within(nestedCard()).queryByLabelText('Add property')).toBeNull();

		await userEvent.click(within(titleBar).getByRole('button', { name: 'Expand' }));

		const typesRow = nestedCard().querySelector<HTMLElement>('.statement-line')!;

		expect(typesRow).toBe(within(nestedCard()).getByRole('group', { name: 'Type' }));
		expect(typesRow.querySelector('.statement-predicate')?.textContent).toBe('type');
		expect(within(typesRow).getByText('Restriction')).toBeTruthy();
		expect(within(nestedCard()).getByRole('group', { name: 'rdfs:label' })).toBeTruthy();
		expect(within(nestedCard()).getByLabelText('Add property')).toBeTruthy();
		expect(titleBar.querySelector('.card-expander vscode-icon')?.getAttribute('name')).toBe('chevron-up');

		await userEvent.click(within(titleBar).getByRole('button', { name: 'Collapse' }));

		expect(within(nestedCard()).queryByRole('group', { name: 'rdfs:label' })).toBeNull();
	});

	it('opens and closes the nested card by a click on its title bar, the focus on its expander each time, and stays open for a click in its rows', async () => {
		await renderCard(NODE_CARD_BODY, false);

		await userEvent.click(nestedCard().querySelector<HTMLElement>('.nested-card-name')!);

		expect(nestedCard().classList.contains('is-open')).toBe(true);
		expect(document.activeElement).toBe(within(titleBarOf(nestedCard())).getByRole('button', { name: 'Collapse' }));

		await userEvent.click(nestedRowOf('rdfs:label').querySelector<HTMLElement>('.statement-predicate')!);

		expect(nestedCard().classList.contains('is-open')).toBe(true);

		await userEvent.click(nestedCard().querySelector<HTMLElement>('.nested-card-name')!);

		expect(nestedCard().classList.contains('is-open')).toBe(false);
		expect(within(nestedCard()).queryByRole('group', { name: 'rdfs:label' })).toBeNull();
		expect(document.activeElement).toBe(within(nestedCard()).getByRole('button', { name: 'Expand' }));
	});

	it('offers the text of the type of an untyped node at once, without a link or a placeholder, and writes the type typed into it', async () => {
		const { host } = await renderCard();
		const header = within(nestedCard()).getByRole('group', { name: 'Type' });

		expect(within(header).queryByRole('button', { name: 'Choose type' })).toBeNull();

		const editor = within(header).getByLabelText('Values');

		expect(editor.getAttribute('data-placeholder')).toBeNull();

		await typeValueText(editor, 'ex:Leaf');
		await applyValueText(editor);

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
	 * The title bar of the nested card of a node.
	 * @param index The index of the node.
	 * @returns The title bar.
	 */
	function headerOf(index: number): HTMLElement {
		return titleBarOf(document.querySelectorAll<HTMLElement>('.resource-card.is-nested')[index]);
	}

	it('moves each nested card among the values of the row by its title bar, collapsed and expanded, in place of a grip', async () => {
		renderTwoNodes();

		expect([0, 1].map(index => headerOf(index).getAttribute('draggable'))).toEqual(['true', 'true']);
		expect(screen.queryAllByRole('button', { name: /^Move value / })).toHaveLength(0);

		await userEvent.click(within(headerOf(0)).getByRole('button', { name: 'Expand' }));

		expect(headerOf(0).getAttribute('draggable')).toBe('true');
		expect(document.querySelector('.resource-card.is-nested .statement-line.is-types-row .statement-predicate')?.getAttribute('draggable')).toBeNull();
	});

	it('moves a nested card down by its command in its title bar, as a move of its value in the document', async () => {
		const { host, anchors } = renderTwoNodes();

		await runCommand('moveDown', within(headerOf(0)).getByRole('button', { name: 'Expand' }));

		expect(host.submitted[0].operations).toEqual([{ op: 'moveValue', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, anchor: anchors[0], target: anchors[1], placement: 'after' }]);
	});

	it('moves a nested card up by its command in its title bar', async () => {
		const { host, anchors } = renderTwoNodes();

		await runCommand('moveUp', within(headerOf(1)).getByRole('button', { name: 'Expand' }));

		expect(host.submitted[0].operations[0]).toEqual({ op: 'moveValue', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, anchor: anchors[1], target: anchors[0], placement: 'before' });
	});
});
