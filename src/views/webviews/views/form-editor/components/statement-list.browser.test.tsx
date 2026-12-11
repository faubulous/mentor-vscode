import { describe, expect, it } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';
import { act, fireEvent, render, within } from '@testing-library/react';
import { RDF, RDFS, XSD } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createListView, createLiteralView, createProperty, createSampleCardBody, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { createTermOption, createTermSearchStub } from '@src/utilities/mocks/term-search-fixtures';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { ResourceCardBodyData, ResourceCardHeaderData } from '../form-editor-model';
import { useMenu } from '../hooks/use-menu';
import { ITermSearchService } from '../services/term-search-service.interface';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { handleArrowKey } from './arrow-key-navigation';
import { ResourceCardTitleBar } from './resource-card-title-bar';
import { StatementList } from './statement-list';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));
const SAMPLE = withAnchors(createSampleCardBody());
/**
 * The page of the tests has no context bar and no toolbar, which the title bar of a card stays under.
 */
const NO_BARS = { height: 'auto', overflow: 'visible', '--form-context-bar-height': '0px' } as React.CSSProperties;

/**
 * The room before the chevron of a card, the chevron, as wide as the gutter of a row, and the gap after it.
 */
const CARD_ROOM = 12;
const GUTTER = 20;
const GUTTER_GAP = 8;

/**
 * Where the text of a card starts, from its left edge: past the room before the chevron, the
 * chevron and the gap after it.
 */
const CONTENT_EDGE = CARD_ROOM + GUTTER + GUTTER_GAP;

/**
 * How far a row reaches out before the text edge, and as far past the end of its cells.
 */
const ROW_REACH = 8;

/**
 * The room after the rows of a card, before its edge.
 */
const CARD_END_ROOM = 6;

/**
 * Where the cells of a row end, from the right edge of the card: before the gutter of the × of the
 * row, the reach of the row and the room after it.
 */
const CONTENT_END = CARD_END_ROOM + ROW_REACH + GUTTER;

/**
 * Where the values of a row of a wide card start, from its left edge: past the predicate column
 * and the gap after it.
 */
const VALUE_EDGE = CONTENT_EDGE + 150 + 12;

/**
 * Where the text of the IRI in the title bar of an expanded card starts: after the tile of its type.
 */
const IRI_EDGE = CONTENT_EDGE + 18 + 6;

/**
 * The height of a line of a text, which wraps single spaced in the line box of a row: the line
 * height of its field, 1.3 times the size of its font.
 * @param field The field of the text.
 * @returns The height.
 */
function textLineOf(field: Element): number {
	return parseFloat(getComputedStyle(field).lineHeight);
}

/**
 * A property with a literal and a resource, whose next value may be either.
 */
const MIXED = withAnchors(createTestCardBody([createProperty('ex:note', [createLiteralView('First'), createIriView('ex:A', 'A')])]));

const RESOURCES = [createResourceListItem('Plant', { label: 'Plant' }), createResourceListItem('Shrub', { label: 'Shrub' })];

/**
 * The title bar of an expanded card, which shows the IRI of its resource.
 * @param props The resource.
 * @returns The title bar.
 */
function ExpandedTitleBar({ cardHeader }: { cardHeader: ResourceCardHeaderData }): React.JSX.Element {
	const menu = useMenu();

	return <ResourceCardTitleBar cardHeader={cardHeader} expanded onToggle={() => undefined} actions={{}} menu={menu} />;
}

/**
 * Render the edited statements about a resource in the form editor, written through a controller over
 * a recording host.
 * @param cardBody The statements.
 * @param others The statements about the blank nodes it shows.
 * @param resources The resources of the document.
 * @param width The width of the card.
 * @param termSearch Searches the terms of the workspace the pickers offer.
 */
async function renderList(cardBody: ResourceCardBodyData = SAMPLE, others: ResourceCardBodyData[] = [], resources = RESOURCES, width = 1000, termSearch?: ITermSearchService) {
	const host = createEditingHostStub();
	const editing = new EditingController(host);
	const dataService = createResourceDataServiceStub([cardBody, ...others]);
	const ui = (current: ResourceCardBodyData) => (
		<div className="form-editor" style={NO_BARS} onKeyDown={event => handleArrowKey(event.nativeEvent)}>
			<FormEditorContext.Provider value={{ readOnly: false, editing, termSearch, namespaces: NAMESPACES, languageTags: {}, resources }}>
				<article className="resource-card is-expanded" style={{ width }}>
					<ExpandedTitleBar cardHeader={createResourceListItem('Tree', { subject: current.subject })} />
					<div className="resource-card-body">
						<StatementList cardBody={current} dataService={dataService} depth={0} visited={[current.subject]} />
					</div>
				</article>
			</FormEditorContext.Provider>
			<button type="button" className="outside">Outside</button>
		</div>
	);
	const result = render(ui(cardBody));

	await Promise.all(Array.from(result.container.querySelectorAll('vscode-textfield')).map(field => (field as unknown as { updateComplete: Promise<unknown> }).updateComplete));

	/**
	 * Deliver the statements for the next version, as the host does after an applied edit.
	 */
	const deliver = async (next: ResourceCardBodyData) => {
		dataService.version++;
		await act(async () => result.rerender(ui(next)));
	};

	return { ...result, host, deliver };
}

/**
 * The last Add property row on the page, which ends the card.
 * @returns The row.
 */
function lastAddProperty(): HTMLElement {
	const addRows = document.querySelectorAll<HTMLElement>('.add-property-row');

	return addRows[addRows.length - 1];
}

/**
 * The codes of the items the annotation picker in an element shows, on its open tab.
 * @param element The element.
 * @returns The codes, in order.
 */
function codesOf(element: HTMLElement): (string | null)[] {
	return Array.from(element.querySelectorAll('.literal-annotation-picker-code')).map(code => code.textContent);
}

/**
 * The code of the item the annotation picker in an element highlights.
 * @param element The element.
 * @returns The code, or `undefined` while none is highlighted.
 */
function activeCodeOf(element: HTMLElement): string | null | undefined {
	return element.querySelector('.literal-annotation-picker-item.is-active .literal-annotation-picker-code')?.textContent;
}

/**
 * The labels of the options a combobox in an element shows.
 * @param element The element.
 * @returns The labels, in order.
 */
function optionLabelsOf(element: HTMLElement): (string | null)[] {
	return Array.from(element.querySelectorAll('.combobox-option-label')).map(option => option.textContent);
}

/**
 * Move the focus out of the list, to a button after it.
 */
async function leaveList(): Promise<void> {
	await act(async () => userEvent.click(document.querySelector<HTMLElement>(".outside")!));
}

/**
 * Where the text of the IRI in the footer of a card starts, from the inside of the border of the card.
 * @param card The card.
 * @returns The offset.
 */
function iriTextOf(card: HTMLElement): number {
	const text = card.querySelector('.resource-card-iri-text')!;

	return Math.round(text.getBoundingClientRect().left + parseFloat(getComputedStyle(text).paddingLeft) - card.getBoundingClientRect().left - card.clientLeft);
}

/**
 * Press an annotation that just appeared, as a person does: the pointer moves away from where it
 * clicked, here to the predicate of the row, and the annotation takes the press once a moment has
 * passed.
 * @param annotation The annotation.
 */
async function pressFreshAnnotation(annotation: HTMLElement): Promise<void> {
	await userEvent.hover(annotation.closest('.statement-line')!.querySelector<HTMLElement>('.statement-predicate')!);
	await expect.poll(() => annotation.classList.contains('is-guarded'), { timeout: 2000 }).toBe(false);
	await userEvent.click(annotation);
}

/**
 * The rows of the list, in order.
 */
function rows(): HTMLElement[] {
	return Array.from(document.querySelectorAll<HTMLElement>('.statement-line:not(.is-types-row)'));
}

/**
 * Press, move or release the left mouse button at a point of the page, as the pointer does, so the
 * browser selects text and picks the targets of the clicks itself.
 * @param type What the button does.
 * @param x The horizontal position in the page.
 * @param y The vertical position in the page.
 */
async function sendMouse(type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number, y: number): Promise<void> {
	await cdp().send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
}

/**
 * Open the menu of a row with a click on its handle, and close it with Escape, which gives the
 * handle the focus.
 * @param row The row.
 */
async function openAndCloseMenu(row: HTMLElement): Promise<void> {
	await userEvent.hover(row);
	await userEvent.click(row.querySelector<HTMLElement>('.row-grip')!);
	await expect.poll(() => document.querySelector('.form-menu')).not.toBeNull();
	await userEvent.keyboard('{Escape}');
}

/**
 * The labels of the pills of a row.
 */
function pillsOf(row: HTMLElement): string[] {
	return Array.from(row.querySelectorAll('.resource-value-label')).map(label => label.textContent ?? '');
}

describe('StatementList, edited in a browser', () => {
	it('writes an edited literal when the focus is tabbed out of its row', async () => {
		const { host } = await renderList();

		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await userEvent.keyboard('{End}s');
		await leaveList();

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'term', term: RdfDataFactory.literal('Trees', 'en') }] }]);
	});

	it('adds a typed resource as a pill and offers the resources of the workspace not among the values', async () => {
		const resources = [createTermOption(`${EXAMPLE_NAMESPACE}Shrub`, 'Shrub'), createTermOption(`${EXAMPLE_NAMESPACE}Shrubbery`, 'Shrubbery', { source: 'workspace' })];
		const termSearch = createTermSearchStub({ resource: resources });

		await renderList(SAMPLE, [], RESOURCES, 1000, termSearch);

		const row = rows()[1];

		await userEvent.click(within(row).getByLabelText('New value'));
		await userEvent.keyboard('shr');

		await expect.poll(() => optionLabelsOf(row)).toEqual(['Shrub', 'Shrubbery']);

		await userEvent.keyboard('{Enter}');
		await userEvent.keyboard('shr');

		await expect.poll(() => optionLabelsOf(row)).toEqual(['Shrubbery']);

		await userEvent.keyboard('{Backspace}{Backspace}{Backspace}ex:Tree{Enter}');

		expect(pillsOf(row)).toEqual(['Thing', 'Shrub', 'ex:Tree']);
	});

	it('walks the gaps between the pills with the caret, selects and removes pills with the keys, the input keeping the focus, and types into the gap of the caret, which the text keeps', async () => {
		await renderList();

		const row = rows()[1];
		const input = within(row).getByLabelText('New value');
		const plantLeft = (): number => within(row).getByText('Plant').getBoundingClientRect().left;

		await userEvent.click(input);
		await userEvent.keyboard('ex:Plant{Enter}');
		await userEvent.keyboard('{ArrowLeft}{Shift>}{ArrowLeft}{/Shift}');

		expect(document.activeElement).toBe(input);
		expect(row.querySelector('.is-selected')?.textContent).toBe('Thing');

		await userEvent.keyboard('{Delete}');

		expect(pillsOf(row)).toEqual(['Plant']);

		await userEvent.keyboard('x{ArrowRight}{ArrowRight}');

		expect(document.activeElement).toBe(input);
		expect((input as unknown as { value: string }).value).toBe('x');
		// The text stands in the gap before Plant, which the arrows do not leave.
		expect(input.getBoundingClientRect().left).toBeLessThan(plantLeft());
	});

	it('lets Alt+Enter go on up to the form, where its command adds a property, taking the text typed into a box and breaking no line of a literal', async () => {
		await renderList();

		const reached: string[] = [];
		const listen = (event: KeyboardEvent): void => {
			if (event.key === 'Enter' && event.altKey) {
				reached.push((event.target as Element).closest('.statement-line')!.getAttribute('aria-label')!);
			}
		};

		document.addEventListener('keydown', listen);

		try {
			const literal = within(rows()[0]).getByLabelText('Value 1') as HTMLTextAreaElement;
			const text = literal.value;
			const row = rows()[1];

			await userEvent.click(literal);
			await userEvent.keyboard('{Alt>}{Enter}{/Alt}');

			expect(literal.value).toBe(text);

			await userEvent.click(within(row).getByLabelText('New value'));
			await userEvent.keyboard('ex:Plant{Alt>}{Enter}{/Alt}');

			expect(pillsOf(row)).toEqual(['Thing', 'Plant']);
			expect(reached).toEqual([rows()[0].getAttribute('aria-label'), row.getAttribute('aria-label')]);
		} finally {
			document.removeEventListener('keydown', listen);
		}
	});

	it('leaves Ctrl+← and Ctrl+→ to the commands that move between the cells, the caret staying in its gap, and selects by Ctrl+Shift+←', async () => {
		await renderList();

		const row = rows()[1];
		const input = within(row).getByLabelText('New value');
		const box = input.closest<HTMLElement>('.resource-values')!;

		await userEvent.click(input);
		await userEvent.keyboard('ex:Plant{Enter}');

		expect(box.dataset.caret).toBe('2');

		await userEvent.keyboard('{Control>}{ArrowLeft}{ArrowRight}{/Control}');

		expect(box.dataset.caret).toBe('2');
		expect(row.querySelector('.is-selected')).toBeNull();

		await userEvent.keyboard('{Control>}{Shift>}{ArrowLeft}{/Shift}{/Control}');

		expect(row.querySelector('.is-selected')?.textContent).toBe('Plant');
	});

	it('puts the caret at the end of the text of the field Ctrl+↓ and Ctrl+↑ go to, in the values as in the predicates', async () => {
		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('First value')]), createProperty('rdfs:comment', [createLiteralView('Second, longer value')])])));
		const first = within(rows()[0]).getByLabelText('Value 1') as HTMLTextAreaElement;
		const second = within(rows()[1]).getByLabelText('Value 1') as HTMLTextAreaElement;

		await userEvent.click(first);
		await userEvent.keyboard('{Control>}{Home}{/Control}');
		await runCommand('focusNextRow');

		expect(document.activeElement).toBe(second);
		expect([second.selectionStart, second.selectionEnd]).toEqual([second.value.length, second.value.length]);

		await userEvent.keyboard('{Control>}{Home}{/Control}');
		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(first);
		expect([first.selectionStart, first.selectionEnd]).toEqual([first.value.length, first.value.length]);

		const predicateInput = (row: HTMLElement): HTMLInputElement => (row.querySelector('.statement-predicate vscode-textfield') as unknown as { wrappedElement: HTMLInputElement }).wrappedElement;

		await userEvent.click(rows()[0].querySelector<HTMLElement>('.statement-predicate vscode-textfield')!);
		await userEvent.keyboard('{Home}');
		await runCommand('focusNextRow');

		const predicate = predicateInput(rows()[1]);

		expect([predicate.selectionStart, predicate.selectionEnd]).toEqual([predicate.value.length, predicate.value.length]);
	});

	it('puts the caret by a click into the box of a list in a nested card, which takes the press for itself rather than the box around the card', async () => {
		const outer = RdfDataFactory.blankNode('class');
		const node = RdfDataFactory.blankNode('restriction');
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')]), createProperty('ex:onProperty', [createIriView('ex:p', 'p')])] });
		const list = createListView(500, [createIriView('ex:Agreement', 'Agreement'), { term: node, editable: true, nested: { term: node, propertyCount: 2 } }]);
		const outerBody = withAnchors({ subject: outer, predicates: [createProperty('rdf:type', [createIriView('owl:Class', 'Class')]), createProperty('ex:intersectionOf', [list])] });

		await renderList(withAnchors(createTestCardBody([createProperty('ex:equivalentClass', [{ term: outer, editable: true, nested: { term: outer, propertyCount: 2 } }])])), [outerBody, nodeCardBody]);
		await userEvent.click(document.querySelector<HTMLElement>('.resource-card.is-nested .nested-card-chevron')!);
		await expect.poll(() => document.querySelector('.list-value-field .resource-values')).not.toBeNull();

		const box = document.querySelector<HTMLElement>('.list-value-field .resource-values')!;
		const agreement = within(box).getByText('Agreement').getBoundingClientRect();
		const bounds = box.getBoundingClientRect();

		// A click on the free room after Agreement puts the caret before the card of the node after it, on the line of Agreement.
		await userEvent.click(box, { position: { x: bounds.width / 2, y: agreement.top - bounds.top + 6 } });

		const input = box.querySelector<HTMLElement>(':scope > .combobox > .input-field')!;
		const card = box.querySelector<HTMLElement>(':scope > .resource-values-block')!;

		expect(document.activeElement).toBe(input);
		// The text of the input starts in the gap after Agreement, its field reaching back by the inset of its text.
		expect(input.parentElement!.getBoundingClientRect().left).toBeGreaterThan(agreement.right);
		expect(input.getBoundingClientRect().bottom).toBeLessThanOrEqual(card.getBoundingClientRect().top + 1);
		expect(Math.abs(input.getBoundingClientRect().top - agreement.top)).toBeLessThan(agreement.height);
	});

	it('edits a pill in place by a double click, starting from its label, Enter taking its text in its place and Escape keeping it', async () => {
		const { host } = await renderList(withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B'), createIriView('ex:C', 'C')])])));
		const row = rows()[0];
		const input = within(row).getByLabelText('New value') as unknown as { value: string };

		await userEvent.dblClick(within(row).getByText('B'));

		expect(pillsOf(row)).toEqual(['A', 'C']);
		expect(input.value).toBe('B');

		await userEvent.keyboard('{Escape}');

		expect(pillsOf(row)).toEqual(['A', 'B', 'C']);
		expect(input.value).toBe('');

		// The label taken as it is keeps the value.
		await userEvent.dblClick(within(row).getByText('B'));
		await userEvent.keyboard('{Enter}');

		expect(pillsOf(row)).toEqual(['A', 'B', 'C']);
		expect(host.submitted).toEqual([]);

		await userEvent.dblClick(within(row).getByText('B'));
		await userEvent.keyboard('{Control>}a{/Control}ex:D{Enter}');
		await leaveList();

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, values: [{ kind: 'existing', anchor: 110 }, { kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}D`) }, { kind: 'existing', anchor: 130 }] }]);
	});

	it('marks the value the caret touches while the box has the focus: the one before the caret, or the first where the caret stands at the start', async () => {
		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B'), createIriView('ex:C', 'C')])])));
		const row = rows()[0];
		const input = within(row).getByLabelText('New value') as unknown as HTMLElement;
		const touched = (): string[] => Array.from(row.querySelectorAll('.is-at-caret')).map(element => element.textContent ?? '');

		expect(touched()).toEqual([]);

		await userEvent.click(input);
		await userEvent.keyboard('{End}');

		expect(touched()).toEqual(['C']);

		await userEvent.keyboard('{ArrowLeft}');

		expect(touched()).toEqual(['B']);

		await userEvent.keyboard('{Home}');

		expect(touched()).toEqual(['A']);

		// Typed text and a selection take the mark away: Backspace then acts on them.
		await userEvent.keyboard('x');

		expect(touched()).toEqual([]);

		await userEvent.keyboard('{Backspace}{Shift>}{ArrowRight}{/Shift}');

		expect(touched()).toEqual([]);

		await leaveList();

		expect(touched()).toEqual([]);
	});

	it('selects every value by Ctrl+A and extends the selection by a click with Shift; typing keeps the values, the caret going after the selection', async () => {
		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B'), createIriView('ex:C', 'C')])])));
		const row = rows()[0];
		const input = within(row).getByLabelText('New value') as unknown as HTMLElement & { value: string };
		const selected = (): string[] => Array.from(row.querySelectorAll('.is-selected')).map(element => element.textContent ?? '');
		const pill = within(row).getByText('B').closest<HTMLElement>('.resource-value')!;

		await userEvent.click(input);
		await userEvent.keyboard('{Control>}a{/Control}');

		expect(selected()).toEqual(['A', 'B', 'C']);

		await userEvent.keyboard('{Home}');
		await userEvent.click(pill, { position: { x: pill.offsetWidth - 2, y: pill.offsetHeight / 2 }, modifiers: ['Shift'] } as never);

		expect(selected()).toEqual(['A', 'B']);

		await userEvent.keyboard('x');

		expect(pillsOf(row)).toEqual(['A', 'B', 'C']);
		expect(selected()).toEqual([]);
		expect(input.value).toBe('x');
		// The text stands in the gap between B and C.
		const centre = input.getBoundingClientRect().left + input.getBoundingClientRect().width / 2;

		expect(centre).toBeGreaterThan(pill.getBoundingClientRect().right);
		expect(centre).toBeLessThan(within(row).getByText('C').getBoundingClientRect().left);
	});

	it('changes the language of a literal with the annotation picker, which opens on its Language tab with the language highlighted', async () => {
		const { host } = await renderList();
		const field = within(rows()[0]).getByLabelText('Value 1');

		await userEvent.click(field);
		await userEvent.click(within(rows()[0]).getByRole('button', { name: 'Language en, change' }));

		const picker = rows()[0].querySelector<HTMLElement>('.literal-annotation-picker')!;

		expect(within(picker).getByRole('tab', { name: 'Language' }).getAttribute('aria-selected')).toBe('true');
		expect(activeCodeOf(rows()[0])).toBe('en');
		expect(document.activeElement).toBe(within(picker).getByRole('combobox', { name: 'Search languages' }));
		expect(document.activeElement?.getAttribute('aria-activedescendant')).toBe(within(picker).getByRole('option', { selected: true }).id);

		await userEvent.click(within(picker).getByRole('option', { name: /^de,/ }));

		expect(within(rows()[0]).getByRole('button', { name: 'Language de, change' })).toBeTruthy();
		expect(document.activeElement).toBe(field);

		await leaveList();

		expect(host.submitted[0].operations[0]).toEqual({ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'term', term: RdfDataFactory.literal('Tree', 'de') }] });
	});

	it('moves the highlight of the annotation picker round its items with the arrows, switches its tabs, and picks with Enter, the focus going back to the value', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:count', [{ term: RdfDataFactory.literal('42', RdfDataFactory.namedNode(XSD.integer)), editable: true }])]));

		await renderList(cardBody);

		const field = within(rows()[0]).getByLabelText('Value 1');

		await userEvent.click(field);
		await userEvent.click(within(rows()[0]).getByRole('button', { name: 'Datatype integer, change' }));

		expect(codesOf(rows()[0])).toEqual(['string', 'boolean', 'integer', 'decimal', 'double', 'date', 'dateTime', 'anyURI', 'resource']);
		expect(activeCodeOf(rows()[0])).toBe('integer');

		await userEvent.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}');

		expect(activeCodeOf(rows()[0])).toBe('anyURI');

		await userEvent.keyboard('{ArrowRight}');

		expect(within(rows()[0]).getByRole('tab', { name: 'Language' }).getAttribute('aria-selected')).toBe('true');

		await userEvent.keyboard('{ArrowLeft}{ArrowDown}{Enter}');

		expect(within(rows()[0]).getByRole('button', { name: 'Datatype decimal, change' })).toBeTruthy();
		expect(rows()[0].querySelector('.literal-annotation-picker')).toBeNull();
		expect(document.activeElement).toBe(field);
		expect((field as HTMLTextAreaElement).value).toBe('42');
	});

	it('closes the annotation picker with Escape, keeping the text and the focus, and with a second press of the annotation', async () => {
		await renderList();

		const field = within(rows()[0]).getByLabelText('Value 1');

		await userEvent.click(field);

		// With the focus, the annotation stands on the subline.
		const annotation = within(rows()[0]).getByRole('button', { name: 'Language en, change' });

		await userEvent.click(annotation);
		await userEvent.keyboard('{Escape}');

		expect(rows()[0].querySelector('.literal-annotation-picker')).toBeNull();
		expect(document.activeElement).toBe(field);

		await userEvent.click(annotation);
		await userEvent.click(annotation);

		expect(rows()[0].querySelector('.literal-annotation-picker')).toBeNull();
		expect(document.activeElement).toBe(field);
	});

	it('opens the annotation picker of a literal by its command, Ctrl+., and closes it by the command again, the focus going back to the value', async () => {
		await renderList();

		const field = within(rows()[0]).getByLabelText('Value 1');

		await userEvent.click(field);
		await runCommand('openAnnotationPicker');

		expect(rows()[0].querySelector('.literal-annotation-picker')).not.toBeNull();
		expect(document.activeElement?.closest('.literal-annotation-picker')).not.toBeNull();

		await runCommand('openAnnotationPicker');

		expect(rows()[0].querySelector('.literal-annotation-picker')).toBeNull();
		expect(document.activeElement).toBe(field);
	});

	it('narrows the items of the annotation picker to those matching its search, offers a language tag it does not list in standard form, and switches tabs with the arrows only while the search is empty', async () => {
		await renderList();

		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await userEvent.click(within(rows()[0]).getByRole('button', { name: 'Language en, change' }));
		await userEvent.keyboard('germ');

		expect(codesOf(rows()[0])).toEqual(['de']);

		await userEvent.keyboard('{ArrowLeft}');

		expect(within(rows()[0]).getByRole('tab', { name: 'Language' }).getAttribute('aria-selected')).toBe('true');

		await userEvent.keyboard('{Control>}a{/Control}gmail');

		expect(within(rows()[0]).getByText('No matching languages')).toBeTruthy();

		await userEvent.keyboard('{Control>}a{/Control}de-ch');

		expect(within(rows()[0]).getByRole('option', { name: 'de-CH, Use this tag' })).toBeTruthy();

		await userEvent.keyboard('{Enter}');

		expect(within(rows()[0]).getByRole('button', { name: 'Language de-CH, change' })).toBeTruthy();
		expect(document.activeElement).toBe(within(rows()[0]).getByLabelText('Value 1'));
	});

	it('searches the datatypes, those of the workspace by their names too', async () => {
		const geo = 'http://www.opengis.net/ont/geosparql#';
		const termSearch = createTermSearchStub({ datatype: [createTermOption(`${geo}wktLiteral`, 'wkt literal', { prefixedName: 'geo:wktLiteral', source: 'workspace' })] });
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:count', [{ term: RdfDataFactory.literal('42', RdfDataFactory.namedNode(XSD.integer)), editable: true }])]));

		await renderList(cardBody, [], RESOURCES, 1000, termSearch);
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await userEvent.click(within(rows()[0]).getByRole('button', { name: 'Datatype integer, change' }));
		await userEvent.keyboard('d');

		expect(codesOf(rows()[0])).toEqual(['decimal', 'double', 'date', 'dateTime']);

		await userEvent.keyboard('{Backspace}wkt');
		await expect.poll(() => codesOf(rows()[0])).toEqual(['geo:wktLiteral']);
	});

	it('offers the languages and datatypes of the workspace after those of the card and those the fields know, and declares the prefix of a picked datatype', async () => {
		const geo = 'http://www.opengis.net/ont/geosparql#';
		const wktLiteral = createTermOption(`${geo}wktLiteral`, 'wkt literal', { prefixedName: 'geo:wktLiteral', source: 'workspace', missingPrefix: { prefix: 'geo', namespace: geo } });
		const termSearch = createTermSearchStub({ datatype: [wktLiteral, createTermOption(XSD.integer, 'integer', { source: 'workspace' })] }, ['fr', 'EN']);
		const cardBody = withAnchors(createTestCardBody([
			createProperty('rdfs:label', [createLiteralView('Baum', 'de-de')]),
			createProperty('ex:location', [{ term: RdfDataFactory.literal('POINT(1 2)'), editable: true }])
		]));
		const { host } = await renderList(cardBody, [], RESOURCES, 1000, termSearch);

		await userEvent.click(within(rows()[1]).getByLabelText('Value 1'));
		await pressFreshAnnotation(within(rows()[1]).getByRole('button', { name: 'Datatype string, change' }));
		await expect.poll(() => codesOf(rows()[1]).slice(9)).toEqual(['geo:wktLiteral']);

		expect(within(rows()[1]).getByRole('option', { name: 'geo:wktLiteral, wkt literal · adds geo:' })).toBeTruthy();

		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => codesOf(rows()[1]).slice(0, 3)).toEqual(['de-DE', 'fr', 'en']);

		await userEvent.keyboard('{ArrowLeft}');
		await userEvent.click(within(rows()[1]).getByRole('option', { name: /geo:wktLiteral/ }));
		await leaveList();

		expect(host.submitted.map(edit => edit.operations)).toEqual([[
			{ op: 'declarePrefix', prefix: 'geo', namespace: geo },
			{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${EXAMPLE_NAMESPACE}location`, values: [{ kind: 'term', term: RdfDataFactory.literal('POINT(1 2)', RdfDataFactory.namedNode(`${geo}wktLiteral`)) }] }
		]]);
	});

	it('moves between the rows by ↑ and ↓ without Ctrl, through the lines of a text first, the caret at the end of the field it goes to', async () => {
		await renderList(withAnchors(createTestCardBody([
			createProperty('rdfs:label', [createLiteralView('First')]),
			createProperty('rdfs:comment', [createLiteralView('Line one\nLine two')]),
			createProperty('skos:note', [createLiteralView('Last')])
		])));

		const [first, second, third] = rows().map(row => within(row).getByLabelText('Value 1') as HTMLTextAreaElement);

		await userEvent.click(first);
		await userEvent.keyboard('{ArrowDown}');

		expect(document.activeElement).toBe(second);
		expect([second.selectionStart, second.selectionEnd]).toEqual([second.value.length, second.value.length]);

		await userEvent.keyboard('{ArrowUp}');

		expect(document.activeElement).toBe(second);
		expect(second.selectionStart).toBeLessThanOrEqual('Line one'.length);

		await userEvent.keyboard('{ArrowUp}');

		expect(document.activeElement).toBe(first);

		await userEvent.keyboard('{ArrowDown}{ArrowDown}');

		expect(document.activeElement).toBe(third);
		expect(third.selectionStart).toBe(third.value.length);
	});

	it('moves through the paragraphs of a comment being edited by ↑ before it leaves the comment for the row above', async () => {
		const label = { ...createProperty('rdfs:label', [createLiteralView('Tree')]), comments: ['the name', '', 'the common name'] };

		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));

		const body = document.querySelector<HTMLElement>('.statement-property-comment .comment-body')!;

		await userEvent.click(body);
		await expect.poll(() => document.activeElement?.classList.contains('ProseMirror')).toBe(true);

		const field = document.activeElement!;

		await userEvent.keyboard('{Control>}{End}{/Control}{ArrowUp}');

		expect(document.activeElement).toBe(field);
		expect(field.querySelector('p')!.contains(window.getSelection()!.anchorNode)).toBe(true);

		await userEvent.keyboard('{ArrowUp}');

		expect(document.activeElement).toBe(within(rows()[0]).getByLabelText('Value 1'));
	});

	it('moves from the start of a value to the predicate of its row by ← and from the end of the predicate to the value by →, the arrows moving the caret inside the text', async () => {
		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Value')])])));

		const field = within(rows()[0]).getByLabelText('Value 1') as HTMLTextAreaElement;
		const predicate = rows()[0].querySelector<HTMLElement>('.statement-predicate vscode-textfield')!;
		const predicateInput = (predicate as unknown as { wrappedElement: HTMLInputElement }).wrappedElement;

		await userEvent.click(field);
		await userEvent.keyboard('{End}{ArrowLeft}');

		expect(document.activeElement).toBe(field);
		expect(field.selectionStart).toBe('Value'.length - 1);

		await userEvent.keyboard('{Home}{ArrowLeft}');

		expect(document.activeElement).toBe(predicate);
		expect(predicateInput.selectionStart).toBe(predicateInput.value.length);

		await userEvent.keyboard('{ArrowLeft}{ArrowRight}');

		expect(document.activeElement).toBe(predicate);

		await userEvent.keyboard('{ArrowRight}');

		expect(document.activeElement).toBe(field);
		expect(field.selectionStart).toBe(field.value.length);
	});

	it('moves from the gap before the first pill of a box to the predicate of its row by ←, which walks the gaps after it', async () => {
		await renderList();

		const row = rows()[1];
		const input = within(row).getByLabelText('New value');
		const box = input.closest<HTMLElement>('.resource-values')!;

		await userEvent.click(input);
		await userEvent.keyboard('{Home}{ArrowRight}');

		expect(box.dataset.caret).toBe('1');

		await userEvent.keyboard('{ArrowLeft}');

		expect(box.dataset.caret).toBe('0');
		expect(row.querySelector('.resource-values')?.contains(document.activeElement)).toBe(true);

		await userEvent.keyboard('{ArrowLeft}');

		expect(row.querySelector('.statement-predicate')?.contains(document.activeElement)).toBe(true);
	});

	it('shows why a number does not fit its datatype under the value, its annotation and frame in the colour of errors, and writes nothing', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:count', [{ term: RdfDataFactory.literal('42', RdfDataFactory.namedNode(XSD.integer)), editable: true }])]));
		const { host } = await renderList(cardBody);
		const field = within(rows()[0]).getByLabelText('Value 1');

		await userEvent.click(field);
		await userEvent.keyboard('{End}.5');
		await runCommand('insertPropertyBelow');

		const problem = within(rows()[0]).getByText('Not a valid integer — expected 42');
		const annotation = within(rows()[0]).getByRole('button', { name: 'Datatype integer, change' });
		const box = field.closest<HTMLElement>('.literal-field-box')!;

		expect(getComputedStyle(annotation).color).toBe(getComputedStyle(problem).color);
		expect(getComputedStyle(box).outlineStyle).toBe('solid');
		expect(getComputedStyle(box).outlineColor).toBe(getComputedStyle(problem).color);
		expect(problem.getBoundingClientRect().top).toBeGreaterThanOrEqual(field.getBoundingClientRect().bottom - 1);
		expect(host.submitted).toEqual([]);
	});

	it('puts the annotation of a literal after its last character at rest, wrapping with the text, and shows a plain string as string only while it has the focus', async () => {
		const text = Array.from({ length: 12 }, (_, index) => `word${index}`).join(' ');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: RdfDataFactory.literal(text, 'en'), editable: true }]), createProperty('rdfs:label', [createLiteralView('Short')])]));

		await renderList(cardBody, [], RESOURCES, 600);

		const annotation = within(rows()[0]).getByRole('button', { name: 'Language en, change' });
		const field = within(rows()[0]).getByLabelText('Value 1');
		const plain = within(rows()[1]).getByLabelText('Value 1');

		// The text takes two lines of text, single spaced, and the annotation stands on the second one.
		expect(Math.round(field.getBoundingClientRect().height)).toBe(Math.round(2 * textLineOf(field)));
		expect(annotation.getBoundingClientRect().top).toBeGreaterThan(field.getBoundingClientRect().top + textLineOf(field));
		expect(annotation.title).toMatch(/^Language: English \((Ctrl\+\.|⌘\.)\)$/);
		expect(within(rows()[1]).queryByRole('button', { name: 'Datatype string, change' })).toBeNull();

		await userEvent.click(plain);

		expect(within(rows()[1]).getByRole('button', { name: 'Datatype string, change' })).toBeTruthy();
	});

	it('puts the annotation of a literal at the bottom right of its field, as far from its end as from its bottom, moving nothing on focus, and opens the picker from the annotation, ending where it ends', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: RdfDataFactory.literal('Short', 'en'), editable: true }])]));

		await renderList(cardBody, [], RESOURCES, 600);

		const field = within(rows()[0]).getByLabelText('Value 1');
		const heightAtRest = rows()[0].getBoundingClientRect().height;
		const annotation = within(rows()[0]).getByRole('button', { name: 'Language en, change' });
		const boxAtRest = rows()[0].querySelector('.literal-field-box')!.getBoundingClientRect();
		const annotationAtRest = annotation.getBoundingClientRect();

		expect(Math.abs((boxAtRest.right - annotationAtRest.right) - (boxAtRest.bottom - annotationAtRest.bottom))).toBeLessThanOrEqual(1);

		await userEvent.click(field);

		const annotationBox = annotation.getBoundingClientRect();
		const fieldBox = field.getBoundingClientRect();

		expect(annotationBox.right).toBeCloseTo(annotationAtRest.right, 0);
		expect(annotationBox.top).toBeCloseTo(annotationAtRest.top, 0);
		expect(annotationBox.top).toBeGreaterThanOrEqual(fieldBox.top);
		expect(annotationBox.bottom).toBeLessThanOrEqual(fieldBox.bottom);
		expect(rows()[0].getBoundingClientRect().height).toBe(heightAtRest);

		await userEvent.click(annotation);

		const pickerBox = rows()[0].querySelector<HTMLElement>('.literal-annotation-picker')!.getBoundingClientRect();

		expect(pickerBox.right).toBeCloseTo(annotationBox.right, 0);
		expect(pickerBox.top).toBeGreaterThanOrEqual(annotationBox.bottom);
	});

	it('shows the language of a literal at rest, and its datatype only while its field has the focus', async () => {
		const cardBody = withAnchors(createTestCardBody([
			createProperty('rdfs:comment', [{ term: RdfDataFactory.literal('Short', 'en'), editable: true }]),
			createProperty('ex:count', [{ term: RdfDataFactory.literal('42', RdfDataFactory.namedNode(XSD.integer)), editable: true }])
		]));

		await renderList(cardBody, [], RESOURCES, 600);

		const [comment, count] = rows();

		expect(within(comment).getByRole('button', { name: 'Language en, change' })).toBeTruthy();
		expect(count.querySelector('.literal-field-annotation')).toBeNull();

		await userEvent.click(within(count).getByLabelText('Value 1'));

		expect(count.querySelector('.literal-field-annotation')?.textContent).toMatch(/integer/);

		await userEvent.click(document.querySelector<HTMLElement>('.outside')!);

		expect(count.querySelector('.literal-field-annotation')).toBeNull();
	});

	it('keeps the text selected by a drag out of a literal field that ends over the predicate of its row', async () => {
		const text = 'An agreement having a balance';
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: RdfDataFactory.literal(text, 'en'), editable: true }])]));

		await renderList(cardBody, [], RESOURCES, 600);

		const field = within(rows()[0]).getByLabelText<HTMLTextAreaElement>('Value 1');
		const fieldBox = field.getBoundingClientRect();
		const predicate = rows()[0].querySelector('.statement-predicate')!.getBoundingClientRect();
		const y = fieldBox.top + fieldBox.height / 2;

		// From after the end of the text back over its start onto the predicate, where the press ends in a click on the row.
		await sendMouse('mouseMoved', fieldBox.left + 250, y);
		await sendMouse('mousePressed', fieldBox.left + 250, y);
		await sendMouse('mouseMoved', fieldBox.left + 100, y);
		await sendMouse('mouseMoved', predicate.left + 20, y);
		await sendMouse('mouseReleased', predicate.left + 20, y);

		expect(document.activeElement).toBe(field);
		expect([field.selectionStart, field.selectionEnd]).toEqual([0, text.length]);
	});

	it('puts the annotation of a focused literal on a line of its own under the text where the last line leaves no room for it', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: RdfDataFactory.literal('x', 'en'), editable: true }])]));

		await renderList(cardBody, [], RESOURCES, 600);

		const field = within(rows()[0]).getByLabelText('Value 1') as HTMLTextAreaElement;
		const copy = rows()[0].querySelector<HTMLElement>('.auto-size-copy')!;

		await userEvent.click(field);

		const annotation = within(rows()[0]).getByRole('button', { name: 'Language en, change' });
		const lineHeight = field.getBoundingClientRect().height;

		// Type on the one line of text until the annotation has no room left beside it.
		while (annotation.getBoundingClientRect().top < field.getBoundingClientRect().top + lineHeight / 2 && field.value.length < 400) {
			await userEvent.keyboard('{End}x');
		}

		const annotationBox = annotation.getBoundingClientRect();
		const fieldBox = field.getBoundingClientRect();

		const box = rows()[0].querySelector('.literal-field-box')!.getBoundingClientRect();

		expect(copy.getClientRects()).toHaveLength(1);
		expect(fieldBox.height).toBeGreaterThan(lineHeight);
		expect(annotationBox.bottom).toBeLessThanOrEqual(fieldBox.bottom + 1);
		// Within the half pixel a line of one and a half times the size of the font leaves.
		expect(Math.abs((box.right - annotationBox.right) - (box.bottom - annotationBox.bottom))).toBeLessThanOrEqual(1.5);
	});

	it('breaks the line with Enter and Shift+Enter, goes on to the field of a new value with Ctrl+Enter, and removes an emptied value with Backspace', async () => {
		const { host } = await renderList();
		const field = within(rows()[0]).getByLabelText('Value 1') as HTMLTextAreaElement;

		await userEvent.click(field);
		await userEvent.keyboard('{End}{Enter}top{Shift>}{Enter}{/Shift}end');

		expect(field.value).toBe('Tree\ntop\nend');
		expect(document.activeElement).toBe(field);
		expect(host.submitted).toEqual([]);

		await userEvent.keyboard('{Control>}{Enter}{/Control}');

		expect(field.value).toBe('Tree\ntop\nend');

		await runCommand('insertPropertyBelow');

		expect(document.activeElement).toBe(within(rows()[0]).getByLabelText('New value'));
		expect(host.submitted[0].operations[0]).toEqual({ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'term', term: RdfDataFactory.literal('Tree\ntop\nend', 'en') }] });

		await userEvent.click(field);
		await userEvent.keyboard('{Control>}a{/Control}{Backspace}{Backspace}');

		expect(within(rows()[0]).queryByLabelText('Value 1')).toBeNull();
		expect(document.activeElement).toBe(within(rows()[0]).getByLabelText('New value'));
	});

	it('draws no box around a field at rest, a fill when pointed at and a frame in the focus colour over the fill with the focus, the field one line box high on the first line of its row, its text off its edges, moving nothing', async () => {
		await renderList();

		const row = rows()[0];
		const input = within(row).getByLabelText('Value 1');
		const field = input.closest<HTMLElement>('.literal-field-box')!;
		const fill = (): string => getComputedStyle(field).getPropertyValue('--field-fill').trim();
		const place = (): string => JSON.stringify(input.getBoundingClientRect());
		const atRest = place();
		const cells = row.querySelector('.statement-cells')!.getBoundingClientRect();
		const rowPad = parseFloat(getComputedStyle(row.querySelector('.statement-cells')!).paddingTop);

		expect(getComputedStyle(input).borderTopWidth).toBe('0px');
		expect(fill()).toBe('');
		expect(getComputedStyle(field).outlineStyle).toBe('none');
		// The field is the line box of the row, which the space of the row surrounds.
		expect(field.getBoundingClientRect().top - cells.top).toBeCloseTo(rowPad, 0);
		expect(field.getBoundingClientRect().height).toBeCloseTo(parseFloat(getComputedStyle(field).getPropertyValue('--line-box')), 0);

		await userEvent.hover(field);

		expect(fill()).toBe(getComputedStyle(field).getPropertyValue('--form-hover').trim());
		expect(getComputedStyle(field).outlineStyle).toBe('none');
		expect(place()).toBe(atRest);

		await userEvent.click(field);

		expect(getComputedStyle(field).outlineStyle).toBe('solid');
		expect(fill()).toBe(getComputedStyle(field).getPropertyValue('--form-field-focus-background').trim());
		expect(place()).toBe(atRest);

		const inset = parseFloat(getComputedStyle(field).getPropertyValue('--form-field-text-inset'));

		expect(input.getBoundingClientRect().left - field.getBoundingClientRect().left).toBeCloseTo(inset, 0);
		expect(field.getBoundingClientRect().right - input.getBoundingClientRect().right).toBeCloseTo(inset, 0);
		// The field ends where the line of its row ends.
		expect(field.getBoundingClientRect().right).toBeCloseTo(row.querySelector('.statement-cells')!.getBoundingClientRect().right, 0);

		// The field of the predicate meets the field of the value, with no gap between them, its text kept off the value.
		const predicate = row.querySelector<HTMLElement>('.statement-predicate vscode-textfield')!;
		const predicateInput = predicate.shadowRoot!.querySelector('input')!;

		expect(predicate.getBoundingClientRect().right).toBeCloseTo(field.getBoundingClientRect().left, 0);
		expect(parseFloat(getComputedStyle(predicateInput).paddingRight)).toBeGreaterThan(0);
	});

	it('runs the line of a row under its cells from the reach before the text edge to the end of the row, the handle under the chevron and the × after the cells', async () => {
		await renderList();

		const card = document.querySelector<HTMLElement>('.resource-card')!;
		const left = card.getBoundingClientRect().left;
		const right = card.getBoundingClientRect().right;
		const cells = rows()[0].querySelector('.statement-cells')!.getBoundingClientRect();
		const grip = rows()[0].querySelector('.row-grip')!.getBoundingClientRect();
		const remove = rows()[0].querySelector('.row-remove')!.getBoundingClientRect();

		expect(Math.round(cells.left - left)).toBe(CONTENT_EDGE);
		expect(Math.round(right - cells.right)).toBe(CONTENT_END);

		// The line is drawn by the row, from its reach before the text edge to its end.
		const line = getComputedStyle(rows()[0], '::after');
		const row = rows()[0].getBoundingClientRect();

		expect(line.borderBottomStyle).toBe('dotted');
		expect(line.left).toBe('0px');
		expect(line.right).toBe('0px');
		expect(Math.round(row.left - left)).toBe(CONTENT_EDGE - ROW_REACH);
		expect(Math.round(right - row.right)).toBe(CARD_END_ROOM);
		// The handle stands under the chevron of the card, the × right after the cells.
		expect(Math.round(grip.left - left)).toBe(CARD_ROOM);
		expect(Math.round(grip.width)).toBe(GUTTER);
		expect(Math.round(remove.left - cells.right)).toBe(0);
		expect(Math.round(row.right - remove.right)).toBe(ROW_REACH);
	});

	it('leaves the focus where the user put it when the edit of the row left is applied', async () => {
		const { host, deliver } = await renderList();

		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await userEvent.keyboard('{End}s');
		await userEvent.click(within(rows()[1]).getByLabelText('New value'));
		await act(async () => host.settle());
		await deliver({ ...SAMPLE, predicates: SAMPLE.predicates.map((property, index) => index === 1 ? { ...property, values: [{ ...property.values[0], term: RdfDataFactory.literal('Trees', 'en'), anchor: 900 }] } : property) });

		expect(host.submitted).toHaveLength(1);
		expect(rows()[1].contains(document.activeElement)).toBe(true);
		expect((within(rows()[0]).getByLabelText('Value 1') as HTMLInputElement).value).toBe('Trees');
	});

	it('adds a new statement typed into the Add property row, which opens a row for it with the focus in its predicate and stays empty', async () => {
		// The host tells that rdfs:seeAlso takes resources, as it knows it to.
		const termSearch = createTermSearchStub({}, [], { [RDFS.seeAlso]: { type: 'resource', source: 'propertyType' } });
		const { host } = await renderList(SAMPLE, [], RESOURCES, 1000, termSearch);

		await userEvent.click(lastAddProperty());
		await userEvent.keyboard('rdfs:seeAlso');

		const row = rows()[2];

		await expect.poll(() => document.activeElement).toBe(within(row).getByLabelText('Predicate'));
		expect((within(row).getByLabelText('Predicate') as HTMLInputElement).value).toBe('rdfs:seeAlso');
		expect((within(lastAddProperty()).getByLabelText('Add property') as HTMLInputElement).value).toBe('');

		await userEvent.keyboard('{Enter}');

		// Enter takes the typed predicate and goes on to the value.
		await expect.poll(() => document.activeElement).toBe(within(row).getByLabelText('New value'));

		// The input shows no hint.
		expect((within(row).getByLabelText('New value') as unknown as { placeholder: string }).placeholder).toBe('');

		await userEvent.keyboard('ex:Plant{Enter}');
		await leaveList();

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`) }] }]);
	});

	it('offers the predicates of the workspace in the row Add property opens, which takes a value once one is picked', async () => {
		const skos = 'http://www.w3.org/2004/02/skos/core#';
		const prefLabel = createTermOption(`${skos}prefLabel`, 'preferred label', { prefixedName: 'skos:prefLabel', source: 'workspace', missingPrefix: { prefix: 'skos', namespace: skos } });
		const termSearch = createTermSearchStub({ predicate: [prefLabel] });
		const { searched } = termSearch;
		const { host } = await renderList(SAMPLE, [], RESOURCES, 1000, termSearch);

		// The key of an insert opens an empty row from the Add property row.
		await userEvent.click(lastAddProperty());
		await runCommand('insertPropertyBelow');

		const row = rows()[2];
		const value = within(row).getByLabelText('New value') as unknown as HTMLElement & { placeholder: string };

		await expect.poll(() => within(row).queryByRole('option', { name: /preferred label/ })).not.toBeNull();
		expect(value.placeholder).toBe('Pick a property first');
		expect(value.getAttribute('aria-readonly')).toBe('true');

		await userEvent.keyboard('pref');
		await expect.poll(() => searched[searched.length - 1]).toBe('pref');
		await userEvent.click(within(row).getByRole('option', { name: /preferred label/ }));

		// The pick goes on to the value, and the field shows the label of the predicate.
		await expect.poll(() => document.activeElement).toBe(within(row).getByLabelText('New value'));
		expect((within(row).getByLabelText('Predicate') as HTMLInputElement).value).toBe('preferred label');
		expect(value.getAttribute('aria-readonly')).toBeNull();

		// Nothing tells the range of the predicate, so its new value starts as text.
		await userEvent.keyboard('Oak');
		await leaveList();

		expect(host.submitted.map(edit => edit.operations)).toEqual([[
			{ op: 'declarePrefix', prefix: 'skos', namespace: skos },
			{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${skos}prefLabel`, values: [{ kind: 'term', term: RdfDataFactory.literal('Oak') }] }
		]]);
	});

	it('offers the classes of the workspace as the type of an untyped blank node', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });
		const plant = createTermOption(`${EXAMPLE_NAMESPACE}Plant`, 'Plant');
		const termSearch = createTermSearchStub({
			class: [plant, createTermOption(`${EXAMPLE_NAMESPACE}Planter`, 'Planter', { source: 'declared' })],
			resource: [plant, createTermOption(`${EXAMPLE_NAMESPACE}Plank`, 'Plank')]
		});

		await renderList(cardBody, [nodeCardBody], RESOURCES, 1000, termSearch);

		const header = within(document.querySelector<HTMLElement>('.resource-card.is-nested')!).getByRole('group', { name: 'Type' });

		await userEvent.click(within(header).getByRole('button', { name: 'Expand' }));
		await userEvent.click(within(header).getByLabelText('New value'));
		await expect.poll(() => document.activeElement).toBe(within(header).getByLabelText('New value'));
		await userEvent.keyboard('plan');

		await expect.poll(() => optionLabelsOf(header)).toEqual(['Plant', 'Planter']);
	});

	it('starts a new blank node with [, puts the focus into the input of its type, and writes it with the type', async () => {
		const { host } = await renderList();
		const row = rows()[1];

		await userEvent.click(within(row).getByLabelText('New value'));
		await userEvent.keyboard('[[');

		const card = within(row).getByRole('group', { name: 'New blank node' });

		await expect.poll(() => document.activeElement).toBe(within(card).getByLabelText('New value'));

		await userEvent.keyboard('ex:Leaf{Enter}');
		await leaveList();

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{
			op: 'setValues',
			subject: TEST_SUBJECT,
			predicate: RDFS.subClassOf,
			values: [
				{ kind: 'existing', anchor: 130 },
				{ kind: 'node', statements: [{ predicate: RDF.type, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Leaf`) }] }] }
			]
		}]);
	});

	it('opens the ⋯ menu of a nested card on its button and on a right-click, and duplicates the node from it', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });
		const { host } = await renderList(cardBody, [nodeCardBody]);
		const card = document.querySelector<HTMLElement>('.resource-card.is-nested')!;
		const menu = () => document.querySelector<HTMLElement>('.form-menu');

		await userEvent.click(within(card).getByRole('button', { name: 'More actions' }));

		expect(menu()).not.toBeNull();
		expect(document.activeElement?.textContent).toMatch(/^Add comment above/);

		await userEvent.keyboard('{Escape}');

		expect(menu()).toBeNull();

		await userEvent.click(card.querySelector<HTMLElement>('.statement-line.is-card-header')!, { button: 'right' });
		await expect.poll(() => menu()).not.toBeNull();
		await userEvent.click(within(menu()!).getByRole('menuitem', { name: 'Duplicate' }));

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.comment, values: [{ kind: 'existing', anchor: 110 }, { kind: 'copy', anchor: 110 }] }]);
	});

	it('shows a long text whole in an expanded card, at rest as with the focus, so no text is cut without a hint', async () => {
		const text = Array.from({ length: 30 }, (_, index) => `word${index}`).join(' ').repeat(4);
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: RdfDataFactory.literal(text, 'en'), editable: true }]), createProperty('rdfs:label', [createLiteralView('Short')])]));

		await renderList(cardBody, [], RESOURCES, 600);

		const long = within(rows()[0]).getByLabelText('Value 1');

		const short = within(rows()[1]).getByLabelText('Value 1');

		await expect.poll(() => Math.round(long.getBoundingClientRect().height)).toBeGreaterThan(3 * textLineOf(long));
		expect(Math.round(short.getBoundingClientRect().height)).toBe(Math.round(textLineOf(short)));

		const atRest = long.getBoundingClientRect().height;

		await userEvent.click(long);

		expect(long.getBoundingClientRect().height).toBe(atRest);
	});

	it('puts the chevron and the ⋮ of a collapsed nested card on one axis, and shows neither the type nor a request for one where it has none, its summary in their place', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

		await renderList(cardBody, [nodeCardBody]);

		const box = document.querySelector<HTMLElement>('.resource-card.is-nested')!;
		const centreOf = (element: Element): number => Math.round(element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2);

		expect(centreOf(within(box).getByRole('button', { name: 'Expand' }))).toBe(centreOf(within(box).getByRole('button', { name: 'More actions' })));
		expect(within(box).queryByRole('button', { name: 'Choose type' })).toBeNull();
		expect(box.querySelector('.statement-line.is-card-header > .statement-cells > .statement-predicate')).toBeNull();
		// The chevron in the gutter of the nested card, the summary past it and the reach of its row.
		expect(Math.round(box.querySelector('.nested-card-summary')!.getBoundingClientRect().left - box.getBoundingClientRect().left)).toBe(GUTTER + ROW_REACH);
	});

	it('gives every row of one line the height of the row token of a wide card, whether it holds a field or pills', async () => {
		await renderList();

		expect(rows().map(row => Math.round(row.getBoundingClientRect().height))).toEqual([29, 29]);
	});

	it('stacks the predicate of a row of a narrow card above its values, both at the content edge, the text of its IRI after the tile', async () => {
		await renderList(SAMPLE, [], RESOURCES, 500);

		const card = document.querySelector<HTMLElement>('.resource-card')!;
		const left = card.getBoundingClientRect().left + card.clientLeft;
		const xOf = (element: Element | null): number => Math.round(element!.getBoundingClientRect().left - left);
		const label = rows()[0];

		expect(xOf(rows()[0].querySelector('.statement-cells'))).toBe(CONTENT_EDGE);
		expect(iriTextOf(card)).toBe(IRI_EDGE);
		expect(xOf(rows()[1].querySelector('.statement-values'))).toBe(CONTENT_EDGE);
		expect(rows()[1].querySelector('.statement-values')!.getBoundingClientRect().top).toBeGreaterThanOrEqual(rows()[1].querySelector('.statement-predicate')!.getBoundingClientRect().bottom - 1);
		expect(getComputedStyle(within(label).getByText('en', { selector: '.literal-field-annotation' })).display).not.toBe('none');
	});

	it.each([1000, 500])('lets the values of a row run to the inset of the row and a nested card to the inset of its row, in a card %ipx wide', async width => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }]), createProperty('rdfs:label', [createLiteralView('Leaf')])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

		await renderList(cardBody, [nodeCardBody], RESOURCES, width);

		const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
		const box = document.querySelector<HTMLElement>('.resource-card.is-nested')!;
		const rightOf = (element: Element): number => Math.round(element.getBoundingClientRect().right);
		const leftOf = (element: Element): number => Math.round(element.getBoundingClientRect().left);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const labelRow = within(card).getAllByRole('group', { name: 'rdfs:label' }).find(row => !box.contains(row))!;


		// The values of a row end at the end of the content, in the card and in the box, inside its border.
		expect(rightOf(card) - card.clientLeft - rightOf(labelRow.querySelector('.statement-values')!)).toBe(CONTENT_END);
		expect(rightOf(box) - rightOf(within(box).getByRole('group', { name: 'rdfs:label' }).querySelector('.statement-values')!)).toBe(ROW_REACH + GUTTER);
		// A narrow card gives the box the whole row from the content edge, a wide one the value column.
		expect(leftOf(box) - leftOf(card) - card.clientLeft).toBe(width < 560 ? CONTENT_EDGE : VALUE_EDGE);
	});

	it('puts the text of the predicates of a wide card at the content edge, the text of its IRI after the tile, and every kind of value at the edge of the value column', async () => {
		await renderList();

		// Measured from the inside of the border of the card.
		const card = document.querySelector<HTMLElement>('.resource-card')!;
		const left = card.getBoundingClientRect().left + card.clientLeft;
		const xOf = (element: Element | null | undefined): number => Math.round(element!.getBoundingClientRect().left - left);
		// The text of a field starts after its border and padding.
		const textOf = (field: Element | null): number => {
			const input = field!.shadowRoot?.querySelector('input') ?? field!;

			return Math.round(xOf(input) + parseFloat(getComputedStyle(input).paddingLeft));
		};

		// The values past the predicate column and the gap after it.
		expect(rows().map(row => textOf(row.querySelector('.statement-predicate vscode-textfield')))).toEqual([CONTENT_EDGE, CONTENT_EDGE]);
		expect(iriTextOf(card)).toBe(IRI_EDGE);
		expect(xOf(rows()[1].querySelector('.resource-value'))).toBe(VALUE_EDGE);
		expect(textOf(within(rows()[0]).getByLabelText('Value 1'))).toBe(VALUE_EDGE);
		expect(textOf(lastAddProperty().querySelector('vscode-textfield'))).toBe(CONTENT_EDGE);
	});

	it('draws a resource as plain text in resource blue, cut at the end of the value column, with no remove button, keeping its width on hover', async () => {
		const long = Array.from({ length: 12 }, () => 'A resource with a label far too long to be shown whole').join(' ');

		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', long)])])));

		const pill = document.querySelector<HTMLElement>('.resource-value')!;
		const width = pill.getBoundingClientRect().width;

		expect(width).toBeLessThanOrEqual(pill.closest('.statement-values')!.getBoundingClientRect().width);
		expect(getComputedStyle(pill).color).toBe('rgb(55, 148, 255)');
		expect(getComputedStyle(pill).backgroundColor).toBe('rgba(0, 0, 0, 0)');
		expect(pill.querySelector('button')).toBeNull();

		await userEvent.hover(pill);

		expect(pill.getBoundingClientRect().width).toBe(width);
	});

	it('shows the grip of a nested card in the gap before the values after a dwell, and moves the card dropped under the last one to the end', async () => {
		const nodes = [RdfDataFactory.blankNode('n1'), RdfDataFactory.blankNode('n2')];
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', nodes.map(node => ({ term: node, editable: true, nested: { term: node, propertyCount: 1 } })))]));
		const { host } = await renderList(cardBody, nodes.map(node => withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView(node.value)])] })));
		const [first, second] = Array.from(document.querySelectorAll<HTMLElement>('.statement-value-movable'));
		const grip = first.querySelector<HTMLElement>('.row-grip')!;
		const card = first.querySelector('.resource-card.is-nested')!.getBoundingClientRect();
		const anchors = cardBody.predicates[0].values.map(value => value.anchor);

		expect(getComputedStyle(grip).visibility).toBe('hidden');
		expect(grip.getBoundingClientRect().right).toBeLessThanOrEqual(card.left);
		expect(grip.getBoundingClientRect().left).toBeGreaterThanOrEqual(first.closest('.statement-line')!.querySelector('.statement-predicate')!.getBoundingClientRect().right);

		await userEvent.hover(first);
		await expect.poll(() => getComputedStyle(grip).visibility).toBe('visible');

		const row = first.closest<HTMLElement>('.statement-line')!;
		const rowBox = row.getBoundingClientRect();
		const below = second.getBoundingClientRect().bottom + 2 - rowBox.top;

		// Dropped in the room under the last card, not on a card.
		await userEvent.dragAndDrop(grip, row, { targetPosition: { x: rowBox.width / 2, y: Math.min(below, rowBox.height - 1) } });
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations[0]).toMatchObject({ op: 'moveValue', anchor: anchors[0], target: anchors[1], placement: 'after' });
	});

	it('moves the comment above a value dragged by its grip onto another value, and marks that value meanwhile', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ ...createLiteralView('first'), comments: ['about first'] }, createLiteralView('second')])]));
		const { host } = await renderList(cardBody);
		const comment = document.querySelector<HTMLElement>('.statement-value-comment')!;
		const grip = comment.querySelector<HTMLElement>('.comment-grip .row-grip')!;
		const second = within(rows()[0]).getByLabelText('Value 2').closest<HTMLElement>('[data-value-index]')!;
		const anchors = cardBody.predicates[0].values.map(value => value.anchor!);

		await userEvent.hover(comment);
		await expect.poll(() => getComputedStyle(grip).visibility).toBe('visible');
		await userEvent.dragAndDrop(grip, second);
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations[0]).toMatchObject({ op: 'moveCommentTo', at: { anchor: anchors[0] }, to: { anchor: anchors[1] } });
		expect(document.querySelector('.is-comment-drop')).toBeNull();
	});

	it('moves a selected pill dragged onto the right half of another to after it, and writes the new order', async () => {
		const { host } = await renderList(withAnchors(createTestCardBody([createProperty('rdfs:subClassOf', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B'), createIriView('ex:C', 'C')])])));
		const wrapperOf = (label: string) => within(document.body).getByText(label).closest<HTMLElement>('[data-value-index]')!;

		await userEvent.click(within(rows()[0]).getAllByLabelText('New value')[0]);
		await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{Shift>}{ArrowLeft}{/Shift}');

		const source = wrapperOf('A').getBoundingClientRect();
		const target = wrapperOf('C').getBoundingClientRect();

		// The pill is grabbed by its left end: the remove button lies over its right end under the pointer.
		await userEvent.dragAndDrop(wrapperOf('A'), wrapperOf('C'), { sourcePosition: { x: 4, y: source.height / 2 }, targetPosition: { x: target.width - 2, y: target.height / 2 } });
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: 120 }, { kind: 'existing', anchor: 130 }, { kind: 'existing', anchor: 110 }] }]);
	});

	it('moves a row dragged by its grip onto the lower half of another to after it, and shows the grip before the predicate field only with the pointer in the row or at the place of the grip', async () => {
		const { host } = await renderList();
		const grip = rows()[0].querySelector<HTMLElement>('.row-grip')!;
		const area = grip.parentElement!.getBoundingClientRect();

		expect(getComputedStyle(grip).visibility).toBe('hidden');

		// Pointing at the place of the grip beside the row, under the grip, shows it after a dwell.
		await userEvent.hover(rows()[0], { position: { x: area.left - rows()[0].getBoundingClientRect().left + area.width / 2, y: area.height - 2 } });

		await expect.poll(() => getComputedStyle(grip).visibility).toBe('visible');
		// The box of the predicate field reaches out by the inset of its text; its underline starts at the content edge.
		expect(grip.getBoundingClientRect().right).toBeLessThanOrEqual(rows()[0].querySelector('.statement-cells')!.getBoundingClientRect().left);

		const target = rows()[1].getBoundingClientRect();

		// Low in the lower half of the row.
		await userEvent.dragAndDrop(grip, rows()[1], { targetPosition: { x: target.width / 2, y: target.height * 0.75 } });
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{ op: 'moveProperty', subject: TEST_SUBJECT, predicate: RDFS.label, target: RDFS.subClassOf, placement: 'after' }]);
	});

	it('moves a row of a nested card, whose type is only inferred, dragged by its grip onto the lower half of another', async () => {
		const node = RdfDataFactory.blankNode('shape');
		const inferredType = { ...createIriView('owl:Class', 'Property Shape'), editable: false, inferred: true };
		const nodeBody = withAnchors(createTestCardBody([
			createProperty('ex:path', [createIriView('ex:p', 'p')]),
			createProperty('ex:maxCount', [createLiteralView('1')]),
			createProperty('ex:minCount', [createLiteralView('1')]),
			createProperty('ex:class', [createIriView('ex:Project', 'Project')])
		]));
		const nested: ResourceCardBodyData = { subject: node, predicates: [createProperty('rdf:type', [inferredType]), ...nodeBody.predicates] };
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:property', [{ term: node, editable: true, nested: { term: node, propertyCount: 5 } }])]));
		const { host } = await renderList(cardBody, [nested]);
		const box = document.querySelector<HTMLElement>('.resource-card.is-nested')!;
		const rowOf = (name: string) => within(box).getByRole('group', { name });
		const expand = within(box).queryByRole('button', { name: 'Expand' });

		if (expand) {
			await userEvent.click(expand);
		}

		const grip = rowOf('ex:maxCount').querySelector<HTMLElement>('.row-grip')!;
		const target = rowOf('ex:minCount').getBoundingClientRect();

		await userEvent.hover(rowOf('ex:maxCount'));

		await userEvent.dragAndDrop(grip, rowOf('ex:minCount'), { targetPosition: { x: target.width / 2, y: target.height * 0.75 } });
		await expect.poll(() => host.submitted.length).toBe(1);

		// Into the gap after the row it is dropped on: before the row that follows that one.
		expect(host.submitted[0].operations).toEqual([{ op: 'moveProperty', subject: node, predicate: `${EXAMPLE_NAMESPACE}maxCount`, target: `${EXAMPLE_NAMESPACE}class`, placement: 'before' }]);
	});

	it('opens the menu of a row under its handle with a click, and gives the focus back to the handle, with its ring, on Escape', async () => {
		await renderList();

		const grip = rows()[0].querySelector<HTMLElement>('.row-grip')!;

		await openAndCloseMenu(rows()[0]);

		expect(document.activeElement).toBe(grip);
		expect(getComputedStyle(grip).outlineStyle).toBe('solid');
		expect(getComputedStyle(grip).visibility).toBe('visible');
	});

	it('keeps the focus on the grip of a row moved down by its arrows, which is put in its new place and loses the focus on the way', async () => {
		const { host, deliver } = await renderList();

		await openAndCloseMenu(rows()[0]);
		await userEvent.keyboard('{ArrowDown}');
		await expect.poll(() => host.submitted.length).toBe(1);
		await act(async () => host.settle({ ok: true, version: 2 }));
		// The pointer leaves the row, whose grip is then hidden unless it holds the focus.
		await userEvent.unhover(rows()[0]);
		await deliver({ ...SAMPLE, predicates: [SAMPLE.predicates[0], SAMPLE.predicates[2], SAMPLE.predicates[1]] });

		expect(rows().map(row => row.getAttribute('aria-label'))).toEqual(['rdfs:subClassOf', 'rdfs:label']);
		await expect.poll(() => document.activeElement).toBe(rows()[1].querySelector('.row-grip'));
	});

	it('keeps the focus on the grip of a row moved by its arrows, once the row stands in its new place', async () => {
		const { host, deliver } = await renderList();

		await openAndCloseMenu(rows()[1]);
		await userEvent.keyboard('{ArrowUp}');
		await expect.poll(() => host.submitted.length).toBe(1);
		await act(async () => host.settle({ ok: true, version: 2 }));
		await deliver({ ...SAMPLE, predicates: [SAMPLE.predicates[0], SAMPLE.predicates[2], SAMPLE.predicates[1]] });
		await new Promise(resolve => setTimeout(resolve, 50));

		expect(rows().map(row => row.getAttribute('aria-label'))).toEqual(['rdfs:subClassOf', 'rdfs:label']);
		expect(document.activeElement).toBe(rows()[0].querySelector('.row-grip'));
	});

	it('puts a pill with a comment on a line of its own, under its comment, which grows with its lines', async () => {
		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), { ...createIriView('ex:B', 'B'), comments: ['about B'] }])])));

		const boxOf = (element: Element | null) => element!.getBoundingClientRect();
		const first = boxOf(document.querySelector('.resource-values [data-value-index="0"]'));
		const rendered = document.querySelector<HTMLElement>('.resource-value-line .comment-body')!;
		const comment = boxOf(rendered);
		const second = boxOf(document.querySelector('.resource-value-line [data-value-index="1"]'));

		expect(comment.top).toBeGreaterThanOrEqual(first.bottom);
		expect(second.top).toBeGreaterThanOrEqual(comment.bottom);
		expect(Math.round(second.left)).toBe(Math.round(first.left));

		await userEvent.click(rendered);
		await expect.poll(() => document.activeElement?.classList.contains('ProseMirror')).toBe(true);

		const field = document.activeElement!;
		const height = boxOf(field).height;

		await userEvent.keyboard('{End}{Enter}and more{Enter}and more');

		expect(boxOf(field).height).toBeGreaterThan(height);
		expect(boxOf(document.querySelector('.resource-value-line [data-value-index="1"]')).top).toBeGreaterThanOrEqual(boxOf(field).bottom);
	});

	it('puts the comment of a property above its row, its # in the gutter of the grips and its text at the content edge, with no line under it', async () => {
		const label = { ...createProperty('rdfs:label', [createLiteralView('Tree')]), comments: ['the name'] };

		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));

		const boxOf = (element: Element | null) => element!.getBoundingClientRect();
		const row = document.querySelector('.statement-line[aria-label="rdfs:label"]')!;
		const comment = row.querySelector('.statement-property-comment')!;
		const cells = boxOf(row.querySelector('.statement-cells'));
		const gutter = boxOf(comment.querySelector('.comment-gutter'));
		const body = boxOf(comment.querySelector('.comment-body'));
		const grip = boxOf(row.querySelector('.row-gutter.is-start'));

		expect(boxOf(comment).bottom).toBeLessThanOrEqual(cells.top);
		expect(Math.round(gutter.left)).toBe(Math.round(grip.left));
		expect(Math.round(gutter.width)).toBe(Math.round(grip.width));
		expect(Math.round(body.left)).toBe(Math.round(cells.left));
		expect(Math.round(body.right)).toBe(Math.round(cells.right));
		expect(getComputedStyle(comment).borderBottomStyle).toBe('none');
	});

	it('keeps the cells of a row with a comment above it where the cells of the other rows stand, however long its text, with its × at its end', async () => {
		const long = 'An agreement having a balance, as in a bank account, or credit card account, or Accounts Receivable account, and some more words to wrap it.';
		const label = { ...createProperty('rdfs:label', [createLiteralView(long)]), comments: ['the name'] };

		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));

		const boxOf = (element: Element | null) => element!.getBoundingClientRect();
		const [plain, commented] = ['rdfs:comment', 'rdfs:label'].map(name => document.querySelector(`.statement-line[aria-label="${name}"]`)!);
		const cellsOf = (row: Element) => boxOf(row.querySelector(':scope > .statement-cells'));
		const endGutterOf = (row: Element) => boxOf(row.querySelector(':scope > .row-gutter.is-end'));

		expect(cellsOf(commented).left).toBe(cellsOf(plain).left);
		expect(cellsOf(commented).right).toBe(cellsOf(plain).right);
		expect(endGutterOf(commented).top).toBe(cellsOf(commented).top);
		expect(endGutterOf(commented).left).toBe(endGutterOf(plain).left);
		expect(boxOf(commented.querySelector('.statement-predicate')).left).toBe(boxOf(plain.querySelector('.statement-predicate')).left);
	});

	it('shows the × of a comment above a row at the end of its line, where the × of a row stands, which removes the comment', async () => {
		const label = { ...createProperty('rdfs:label', [createLiteralView('Tree')]), comments: ['the name'] };
		const { host } = await renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));
		const row = document.querySelector('.statement-line[aria-label="rdfs:label"]')!;
		const remove = row.querySelector<HTMLElement>('.statement-property-comment .row-remove')!;
		const rowRemove = row.querySelector<HTMLElement>(':scope > .row-gutter.is-end > .row-remove')!;
		const body = row.querySelector<HTMLElement>('.statement-property-comment .comment-body')!;

		expect(getComputedStyle(remove).visibility).toBe('hidden');
		expect(Math.round(remove.getBoundingClientRect().left)).toBe(Math.round(rowRemove.getBoundingClientRect().left));
		expect(remove.getBoundingClientRect().bottom).toBeLessThanOrEqual(row.querySelector(':scope > .statement-cells')!.getBoundingClientRect().top + 1);

		body.focus();

		expect(getComputedStyle(remove).visibility).toBe('visible');

		await userEvent.click(remove);

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'property', subject: TEST_SUBJECT, predicate: RDFS.label }, lines: [''] }]);
	});

	it('edits a comment in place, where Enter breaks its paragraph without writing the row, and Ctrl+Enter writes it', async () => {
		const label = { ...createProperty('rdfs:label', [createLiteralView('Tree')]), comments: ['the name'] };
		const { host } = await renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));
		const body = document.querySelector<HTMLElement>('.statement-property-comment .comment-body')!;
		const left = body.querySelector('p')!.getBoundingClientRect().left;

		await userEvent.click(body);
		await expect.poll(() => document.activeElement?.classList.contains('ProseMirror')).toBe(true);

		const field = document.activeElement!;

		expect(Math.round(field.querySelector('p')!.getBoundingClientRect().left)).toBe(Math.round(left));
		expect(getComputedStyle(body).outlineStyle).toBe('solid');

		await userEvent.keyboard('{End}{Enter}the common name');

		expect(field.querySelectorAll('p')).toHaveLength(2);
		expect(host.submitted).toEqual([]);

		await userEvent.keyboard('{Control>}{Enter}{/Control}');

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'property', subject: TEST_SUBJECT, predicate: RDFS.label }, lines: ['the name', '', 'the common name'] }]);
	});

	it('ends the card with the Add property row, as high as a row, under the line of a row, with its placeholder alone', async () => {
		await renderList();

		const addRow = lastAddProperty();
		const field = within(addRow).getByLabelText('Add property');
		const lastRow = rows()[rows().length - 1];
		const line = getComputedStyle(lastRow, '::after');

		expect((field as unknown as { placeholder: string }).placeholder).toBe('Add property');
		expect(addRow.textContent).toBe('');
		expect(addRow.querySelector('svg')).toBeNull();
		expect(Math.round(addRow.getBoundingClientRect().height)).toBe(Math.round(rows()[0].getBoundingClientRect().height));

		// One line between the last row and the Add property row: the line under the last row, as under any other.
		expect(line.borderBottomStyle).toBe(getComputedStyle(rows()[0], '::after').borderBottomStyle);
		expect(line.borderBottomColor).toBe(getComputedStyle(rows()[0], '::after').borderBottomColor);
		expect(getComputedStyle(addRow, '::before').content).toBe('none');
		expect(Math.round(addRow.getBoundingClientRect().top)).toBe(Math.round(lastRow.getBoundingClientRect().bottom));
	});

	it('opens the comment at the end of the card for # typed into the Add property row', async () => {
		await renderList();

		await userEvent.click(lastAddProperty());
		await userEvent.keyboard('#');

		await expect.poll(() => document.activeElement?.closest('.statement-end-comment')).not.toBeNull();
		expect(rows().map(row => row.getAttribute('aria-label'))).not.toContain('New statement');
	});

	it('stops Tab at the values and the Add property row only', async () => {
		await renderList();

		const stops: Element[] = [];

		for (let step = 0; step < 12 && !stops.some(stop => stop.matches('.add-property-row .input-field')); step++) {
			await userEvent.keyboard('{Tab}');

			if (document.activeElement && document.activeElement !== document.body) {
				stops.push(document.activeElement);
			}
		}

		expect(stops.length).toBeGreaterThan(1);
		expect(stops.filter(stop => !stop.matches('.literal-field-input, .is-adder .input-field, .comment-body, .add-property-row .input-field'))).toEqual([]);
		expect(stops[stops.length - 1].matches('.add-property-row .input-field')).toBe(true);
	});

	it('shows no focus ring on the grip of a row while the row is dragged', async () => {
		await renderList();

		const grip = rows()[1].querySelector<HTMLElement>('.row-grip')!;

		// Focused while the focus is in its row, the grip shows its ring, as a click on it leaves its arrows working.
		await userEvent.click(rows()[1].querySelector('.statement-predicate vscode-textfield')!);
		await expect.poll(() => getComputedStyle(grip).visibility).toBe('visible');
		await act(async () => grip.focus());

		expect(document.activeElement).toBe(grip);
		expect(getComputedStyle(grip).outlineStyle).toBe('solid');

		await act(async () => {
			fireEvent.dragStart(grip, { dataTransfer: new DataTransfer() });
		});

		expect(getComputedStyle(grip).outlineStyle).toBe('none');
	});

	it('draws the icon of the grip of a row under the pointer in the colour of the text and the line of its row in the colour of the border of a field, without a tint', async () => {
		await renderList();

		const grip = rows()[0].querySelector<HTMLElement>('.row-grip')!;
		const icon = grip.querySelector('vscode-icon')!;
		const guide = 'rgb(112, 113, 114)';
		const foreground = 'rgb(230, 231, 232)';
		const editor = document.querySelector<HTMLElement>('.form-editor')!;

		editor.style.setProperty('--vscode-input-border', guide);
		editor.style.setProperty('--vscode-foreground', foreground);
		await userEvent.hover(rows()[0]);

		expect(getComputedStyle(icon).color).not.toBe(foreground);
		expect(getComputedStyle(rows()[0], '::after').borderBottomColor).not.toBe(guide);

		await userEvent.hover(grip);

		expect(getComputedStyle(grip).backgroundColor).toBe('rgba(0, 0, 0, 0)');
		expect(getComputedStyle(icon).color).toBe(foreground);
		expect(getComputedStyle(rows()[0], '::after').borderBottomColor).toBe(guide);

	});

	it('moves a row dropped over the first row of the card to the top, and one dropped under the last row to the bottom', async () => {
		const { host, unmount } = await renderList();
		const gripOf = (row: HTMLElement) => row.querySelector<HTMLElement>('.row-grip')!;
		const first = rows()[0];

		await userEvent.hover(rows()[1]);
		await userEvent.dragAndDrop(gripOf(rows()[1]), first, { targetPosition: { x: first.getBoundingClientRect().width / 2, y: 3 } });
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{ op: 'moveProperty', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, target: RDFS.label, placement: 'before' }]);

		unmount();

		const bottom = await renderList();

		await userEvent.hover(rows()[0]);
		const list = document.querySelector<HTMLElement>('.statement-list')!;

		await userEvent.dragAndDrop(gripOf(rows()[0]), list, { targetPosition: { x: list.getBoundingClientRect().width / 2, y: list.getBoundingClientRect().height - 2 } });
		await expect.poll(() => bottom.host.submitted.length).toBe(1);

		expect(bottom.host.submitted[0].operations).toEqual([{ op: 'moveProperty', subject: TEST_SUBJECT, predicate: RDFS.label, target: RDFS.subClassOf, placement: 'after' }]);
	});

	it('holds the blank nodes of a row in the box of its values, which Ctrl+↓ goes through, into the fields of an expanded card and then to the caret after it', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')]), createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

		await renderList(cardBody, [nodeCardBody]);

		const row = rows()[1];

		await userEvent.click(within(row).getByRole('button', { name: 'Expand' }));
		await expect.poll(() => within(row).queryByDisplayValue('Leaf')).not.toBeNull();

		expect(within(row).queryByRole('button', { name: 'Add value' })).toBeNull();

		const field = within(rows()[0]).getByLabelText('Value 1');

		const box = row.querySelector<HTMLElement>(':scope > .statement-cells > .statement-values > .statement-value.is-adder > .resource-values')!;
		const input = box.querySelector<HTMLElement>(':scope > .combobox > vscode-textfield')!;
		const nestedCard = row.querySelector<HTMLElement>('.resource-card.is-nested')!;

		// Ctrl+↓ goes into the card, which starts the box: its type, its label and its Add property row, then to the end of the box, after the card.
		await userEvent.click(field);
		await runCommand('focusNextRow');

		expect(nestedCard.querySelector('.statement-line.is-card-header')!.contains(document.activeElement)).toBe(true);

		await runCommand('focusNextRow');

		expect(document.activeElement).toBe(within(nestedCard).getByDisplayValue('Leaf'));

		await runCommand('focusNextRow');

		expect(nestedCard.querySelector('.add-property-row')!.contains(document.activeElement)).toBe(true);

		await runCommand('focusNextRow');

		expect(box.contains(nestedCard)).toBe(true);
		expect(input.matches(':focus-within')).toBe(true);
		expect(input.getBoundingClientRect().top).toBeGreaterThanOrEqual(row.querySelector('.resource-card.is-nested')!.getBoundingClientRect().bottom);

		// ← puts the caret before the card, and Shift with → selects the card, as it selects a pill.
		const card = box.querySelector<HTMLElement>(':scope > .resource-values-block')!;

		await userEvent.keyboard('{ArrowLeft}');

		expect(input.matches(':focus-within')).toBe(true);
		expect(input.getBoundingClientRect().bottom).toBeLessThanOrEqual(card.getBoundingClientRect().top + 1);

		await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');

		expect(card.classList.contains('is-selected')).toBe(true);
		expect(input.matches(':focus-within')).toBe(true);
		// The selected card lies on the fill of the selection, as selected pills do.
		const editor = document.querySelector<HTMLElement>('.form-editor')!;

		editor.style.setProperty('--vscode-editor-selectionBackground', 'rgb(38, 79, 120)');
		editor.style.setProperty('--vscode-editor-background', 'rgb(31, 31, 31)');

		expect(getComputedStyle(card).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
		// The caret still shows, as in the editors of VS Code.
		expect(getComputedStyle((input as unknown as { wrappedElement: HTMLInputElement }).wrappedElement).caretColor).not.toBe('rgba(0, 0, 0, 0)');

		// A click into the card takes the caret and the selection away, so no empty line stays before the card.
		await userEvent.click(within(card).getByDisplayValue('Leaf'));

		expect(card.classList.contains('is-selected')).toBe(false);
		expect(getComputedStyle(card).backgroundColor).toBe('rgba(0, 0, 0, 0)');
		expect(box.classList.contains('is-input-before-block')).toBe(false);

		// Ctrl+↑ from the end of the box, after the card, goes back into the card, to its Add property row.
		input.focus();
		await userEvent.keyboard('{End}');
		await runCommand('focusPreviousRow');

		expect(nestedCard.querySelector('.add-property-row')!.contains(document.activeElement)).toBe(true);

		// Enter on the card selected alone goes into its first field, in the first row of the card.
		input.focus();
		await userEvent.keyboard('{End}{Shift>}{ArrowLeft}{/Shift}{Enter}');

		const firstRow = card.querySelector('.statement-list > .statement-line')!;

		expect(firstRow.contains(document.activeElement)).toBe(true);
		expect(card.classList.contains('is-selected')).toBe(false);

		// Ctrl+↑ from the first row of the card goes on to the field before it: nothing stands before the card in its box, so to the row above.
		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(field);

		// Ctrl+↓ from the last row of the card goes to its Add property row, and from there to the end of the box, the caret after the card.
		await userEvent.click(within(card).getByDisplayValue('Leaf'));
		await runCommand('focusNextRow');

		expect(card.querySelector('.add-property-row')?.contains(document.activeElement)).toBe(true);

		await runCommand('focusNextRow');

		expect(input.matches(':focus-within')).toBe(true);
		expect(box.classList.contains('is-input-after-block')).toBe(true);
	});

	it('shows the text cursor in the box of a row of blank nodes only where a click puts the caret, on its free room, not on the card nor on a predicate that is no field', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

		await renderList(cardBody, [nodeCardBody]);

		const row = rows()[0];
		const box = row.querySelector<HTMLElement>(':scope > .statement-cells > .statement-values > .statement-value.is-adder > .resource-values')!;
		const card = box.querySelector<HTMLElement>('.resource-card.is-nested')!;
		const input = box.querySelector<HTMLElement>(':scope > .combobox > vscode-textfield')!;
		const cardBox = card.getBoundingClientRect();
		const boxBounds = box.getBoundingClientRect();

		expect(getComputedStyle(box).cursor).toBe('text');
		expect(getComputedStyle(card).cursor).not.toBe('text');
		// A predicate that is no field, as the type of a card, shows no text cursor; the input of a predicate field keeps its own.
		expect(getComputedStyle(document.querySelector('.statement-line.is-types-row .statement-predicate')!).cursor).toBe('default');
		expect(getComputedStyle(row.querySelector('.statement-predicate vscode-textfield')!.shadowRoot!.querySelector('input')!).cursor).toBe('text');

		// The free room of the box before the card.
		await userEvent.click(box, { position: { x: Math.max(1, Math.floor((cardBox.left - boxBounds.left) / 2)), y: Math.round(cardBox.top - boxBounds.top + cardBox.height / 2) } });

		expect(input.matches(':focus-within')).toBe(true);
	});

	it('puts the caret before the type of a nested card as it does before the resources of a row, the chip a gap after it', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 2 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdf:type', [createIriView('owl:Class', 'Class')]), createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A')])] });

		await renderList(cardBody, [nodeCardBody]);
		await userEvent.click(within(rows()[0]).getByRole('button', { name: 'Expand' }));

		await expect.poll(() => document.querySelector('.resource-card.is-nested .statement-line[aria-label="rdfs:seeAlso"]')).not.toBeNull();

		const card = document.querySelector<HTMLElement>('.resource-card.is-nested')!;

		// The room before the chip with the caret at the start of the box, from the start of the box.
		const roomBeforeChip = async (row: HTMLElement): Promise<number> => {
			const box = row.querySelector<HTMLElement>('.resource-values')!;

			await userEvent.click(box.querySelector<HTMLElement>(':scope > .combobox vscode-textfield')!);
			await userEvent.keyboard('{Home}');

			return Math.round(box.querySelector('.resource-value')!.getBoundingClientRect().left - box.getBoundingClientRect().left);
		};

		const typeRoom = await roomBeforeChip(card.querySelector<HTMLElement>('.statement-line.is-card-header')!);
		const rowRoom = await roomBeforeChip(card.querySelector<HTMLElement>('.statement-line[aria-label="rdfs:seeAlso"]')!);

		expect(typeRoom).toBe(rowRoom);
		expect(typeRoom).toBeLessThan(30);
	});

	it('keeps the handle, the predicate and the × of a row that starts with a collapsed nested card on the line of the header of the card, the row as high as any', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

		await renderList(cardBody, [nodeCardBody]);

		const row = rows()[0];
		const centreOf = (element: Element): number => element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2;
		const box = row.querySelector('.resource-card.is-nested')!;
		// The line of the text of the predicate field, which fills the row.
		const centre = centreOf(row.querySelector('.statement-predicate vscode-textfield')!.shadowRoot!.querySelector('.root')!);

		expect(Math.round(row.getBoundingClientRect().height)).toBe(29);

		for (const element of [box.querySelector('.nested-card-chevron')!, row.querySelector('.row-grip > vscode-icon')!, row.querySelector(':scope > .row-gutter > .row-remove')!]) {
			expect(Math.abs(centreOf(element) - centre)).toBeLessThanOrEqual(1);
		}
	});

	it('starts the text of the input of a row of resources as far after the last pill as the pills stand apart', async () => {
		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B')])])));

		const row = rows()[0];

		await userEvent.click(within(row).getByLabelText('New value'));

		const pills = row.querySelectorAll('.resource-values [data-value-index]');
		const inner = (within(row).getByLabelText('New value') as unknown as { wrappedElement: HTMLInputElement }).wrappedElement;
		const textStart = inner.getBoundingClientRect().left + parseFloat(getComputedStyle(inner).paddingLeft) + parseFloat(getComputedStyle(inner).borderLeftWidth);
		const pillGap = pills[1].getBoundingClientRect().left - pills[0].getBoundingClientRect().right;

		expect(Math.round(textStart - pills[1].getBoundingClientRect().right)).toBe(Math.round(pillGap));
	});

	it('keeps text typed into the input of a row of resources, with resource at the end of the field, which shows with the focus and becomes a button with the first character', async () => {
		await renderList(MIXED);

		const row = rows()[0];
		const input = within(row).getByLabelText('New value');

		// At rest the box shows no kind.
		expect(row.querySelector('.resource-values-type')).toBeNull();

		await userEvent.click(input);

		// The focused empty input shows the kind of its values where the type of typed text will stand, only to show it.
		const shown = row.querySelector<HTMLElement>('.resource-values-type')!;
		const shownBox = shown.getBoundingClientRect();

		expect(shown.textContent).toBe('resource');
		expect(getComputedStyle(shown).pointerEvents).toBe('none');
		expect(within(row).queryByRole('button', { name: /^New value/ })).toBeNull();

		await userEvent.keyboard('Tall');

		const marker = within(row).getByRole('button', { name: 'New value resource, change' });
		const copy = row.querySelector('.combobox-suffix-copy')!;

		// After the typed text, at the end of the field, as the annotation of a literal: the copy of the text starts where the text of the input starts.
		const inner = (within(row).getByLabelText('New value') as unknown as { wrappedElement: HTMLInputElement }).wrappedElement;

		expect(marker.textContent).toBe('resource');
		expect(copy.textContent).toBe('Tall');
		expect(Math.round(copy.getBoundingClientRect().left)).toBe(Math.round(inner.getBoundingClientRect().left + parseFloat(getComputedStyle(inner).paddingLeft)));

		const range = document.createRange();

		range.selectNodeContents(copy);

		const box = row.querySelector('.resource-values')!.getBoundingClientRect();
		const markerBox = marker.getBoundingClientRect();

		expect(markerBox.left).toBeGreaterThan(range.getBoundingClientRect().right + 12);
		expect(Math.abs((box.right - markerBox.right) - (box.bottom - markerBox.bottom))).toBeLessThanOrEqual(1);
		expect(markerBox.right).toBeCloseTo(shownBox.right, 0);
		expect(row.querySelector('.resource-values-type')).toBeNull();

		await userEvent.keyboard(' oak');

		expect(within(row).getByLabelText<HTMLInputElement>('New value').value).toBe('Tall oak');
		expect(within(row).queryByLabelText('Value 3')).toBeNull();
	});

	it('shows the kind of the values at the end of the box while the caret stands before a pill, and the type of typed text there', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'Agreement')])]));

		await renderList(cardBody);

		const row = rows()[0];
		const box = row.querySelector<HTMLElement>('.resource-values')!;

		await userEvent.click(within(row).getByLabelText('New value'));

		const atEnd = row.querySelector('.resource-values-type')!.getBoundingClientRect();
		const height = box.getBoundingClientRect().height;

		await userEvent.keyboard('{Home}');

		const beforePill = row.querySelector('.resource-values-type')!.getBoundingClientRect();

		// The values stay where they stood, and the kind where it stood with the caret at the end.
		expect(box.getAttribute('data-caret')).toBe('0');
		expect(beforePill.right).toBeCloseTo(atEnd.right, 0);
		expect(beforePill.bottom).toBeCloseTo(atEnd.bottom, 0);
		expect(box.getBoundingClientRect().height).toBe(height);

		await userEvent.keyboard('x');

		const marker = within(row).getByRole('button', { name: /^New value/ }).getBoundingClientRect();

		expect(marker.right).toBeCloseTo(atEnd.right, 0);
		expect(row.querySelector('.resource-values-type')).toBeNull();
	});

	it('shows the kind of the values of a focused box of resources on the line of its input, also in the row of the types, and none at rest', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const labels = ['Agreement', 'Balance', 'Contract', 'Deposit', 'Equity', 'Forward', 'Guarantee', 'Hedge', 'Instrument'];
		const cardBody = withAnchors(createTestCardBody([
			createProperty('rdfs:seeAlso', labels.map((label, index) => createIriView(`ex:N${index}`, label))),
			createProperty('ex:part', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])
		]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

		await renderList(cardBody, [nodeCardBody], RESOURCES, 480);

		const row = rows().find(candidate => candidate.getAttribute('aria-label') === 'rdfs:seeAlso')!;

		expect(document.querySelector('.resource-values-type')).toBeNull();

		const input = within(row).getByLabelText('New value');

		await userEvent.click(input);

		const shown = row.querySelector('.resource-values-type')!.getBoundingClientRect();
		const field = input.getBoundingClientRect();
		const box = row.querySelector('.resource-values')!.getBoundingClientRect();
		const part = rows().find(candidate => candidate.getAttribute('aria-label') === 'ex:part')!;
		const card = part.querySelector('.resource-card.is-nested')!.getBoundingClientRect();

		// It stands on the line of the input, the last of the box, at its end.
		expect(Math.abs((shown.top + shown.height / 2) - (field.top + field.height / 2))).toBeLessThanOrEqual(1);
		expect(Math.abs((box.right - shown.right) - (box.bottom - shown.bottom))).toBeLessThanOrEqual(1);
		// A box ending in the card of a node keeps no line for its input at rest.
		expect(Math.round(part.getBoundingClientRect().bottom - card.bottom)).toBeLessThanOrEqual(4);

		const types = document.querySelector<HTMLElement>('.statement-line.is-types-row')!;

		await userEvent.click(within(types).getByLabelText('New value'));

		expect(types.querySelector('.resource-values-type')?.textContent).toBe('resource');
		expect(row.querySelector('.resource-values-type')).toBeNull();
	});

	it('starts a literal at the first character typed into the input of a row of literals, keeping the caret', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:note', [createIriView('ex:A', 'A'), createLiteralView('First')])]));
		const { host } = await renderList(cardBody);
		const row = rows()[0];

		await userEvent.click(within(row).getByLabelText('New value'));
		await userEvent.keyboard('Tall oak');

		const literal = within(row).getByLabelText('Value 3') as HTMLTextAreaElement;

		expect(literal.value).toBe('Tall oak');
		expect(document.activeElement).toBe(literal);
		expect(within(row).getByLabelText<HTMLInputElement>('New value').value).toBe('');

		await leaveList();

		expect(host.submitted[0].operations[0]).toMatchObject({ op: 'setValues', values: [{ kind: 'existing' }, { kind: 'existing' }, { kind: 'term', term: RdfDataFactory.literal('Tall oak') }] });
	});

	it('starts a literal of the datatype the range of the predicate names, before the type of its values, and suggests no other datatype', async () => {
		const cardBody = withAnchors(createTestCardBody([
			{ ...createProperty('ex:planted', [createIriView('ex:A', 'A')]), range: { type: 'literal', datatype: XSD.date, source: 'range' } },
			{ ...createProperty('ex:note', [createLiteralView('First')]), range: { type: 'literal', datatype: XSD.string, source: 'range' } }
		]));

		await renderList(cardBody);

		await userEvent.click(within(rows()[0]).getByLabelText('New value'));
		await userEvent.keyboard('2024-02-29');

		expect((within(rows()[0]).getByLabelText('Value 2') as HTMLTextAreaElement).value).toBe('2024-02-29');
		expect(within(rows()[0]).getByRole('button', { name: 'Datatype date, change' })).toBeTruthy();

		// A row of literals shows the input of a new value once Ctrl+Enter in a literal gives it the focus.
		await userEvent.click(within(rows()[1]).getByLabelText('Value 1'));
		await runCommand('insertPropertyBelow');
		await expect.poll(() => document.activeElement).toBe(within(rows()[1]).getByLabelText('New value'));
		await userEvent.keyboard('42');

		expect((within(rows()[1]).getByLabelText('Value 2') as HTMLTextAreaElement).value).toBe('42');
		expect(within(rows()[1]).queryByRole('button', { name: /^Suggested datatype/ })).toBeNull();
		expect(within(rows()[1]).getByRole('button', { name: 'Datatype string, change' })).toBeTruthy();
	});

	it('starts a text value with " in the empty input, which suggests the datatype its text looks like', async () => {
		await renderList(MIXED);

		const row = rows()[0];

		await userEvent.click(within(row).getByLabelText('New value'));
		await userEvent.keyboard('"');

		const literal = within(row).getByLabelText('Value 3') as HTMLTextAreaElement;

		expect(document.activeElement).toBe(literal);
		expect(literal.value).toBe('');

		await userEvent.keyboard('2024-02-29');

		expect(within(row).getByRole('button', { name: 'Suggested datatype date, accept' }).textContent).toBe('date?');

		await userEvent.keyboard('{Tab}');

		expect(within(row).getByRole('button', { name: 'Datatype date, change' })).toBeTruthy();
		expect(document.activeElement).toBe(literal);
	});

	it('opens the annotation picker of the type with resource first and highlighted, and makes the typed text a literal of the language picked', async () => {
		const { host } = await renderList(MIXED);
		const row = rows()[0];

		await userEvent.click(within(row).getByLabelText('New value'));
		await userEvent.keyboard('Oak');
		await pressFreshAnnotation(within(row).getByRole('button', { name: 'New value resource, change' }));

		expect(codesOf(row).slice(0, 3)).toEqual(['resource', 'string', 'boolean']);
		expect(activeCodeOf(row)).toBe('resource');

		// Under its annotation, ending where it ends, as the picker of a literal.
		const marker = within(row).getByRole('button', { name: 'New value resource, change' }).getBoundingClientRect();
		const picker = row.querySelector<HTMLElement>('.literal-annotation-picker')!.getBoundingClientRect();

		expect(Math.round(picker.right)).toBe(Math.round(marker.right));
		expect(picker.top).toBeGreaterThanOrEqual(marker.bottom);

		await userEvent.click(within(row.querySelector<HTMLElement>('.literal-annotation-picker')!).getByRole('tab', { name: 'Language' }));
		await userEvent.click(within(row.querySelector<HTMLElement>('.literal-annotation-picker')!).getByRole('option', { name: /^de,/ }));

		const literal = within(row).getByLabelText('Value 3') as HTMLTextAreaElement;

		expect(literal.value).toBe('Oak');
		expect(within(row).getByRole('button', { name: 'Language de, change' })).toBeTruthy();
		await expect.poll(() => document.activeElement).toBe(literal);

		await leaveList();

		expect(host.submitted[0].operations[0]).toMatchObject({ values: [{ kind: 'existing' }, { kind: 'existing' }, { kind: 'term', term: RdfDataFactory.literal('Oak', 'de') }] });
	});

	it('makes a literal the resource its text names with resource in its annotation picker, after the datatypes the fields know', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:note', [{ term: RdfDataFactory.literal('ex:Tree'), editable: true }])]));
		const { host } = await renderList(cardBody);
		const row = rows()[0];

		await userEvent.click(within(row).getByLabelText('Value 1'));
		await pressFreshAnnotation(within(row).getByRole('button', { name: 'Datatype string, change' }));

		expect(codesOf(row).slice(7, 9)).toEqual(['anyURI', 'resource']);

		await userEvent.click(within(row.querySelector<HTMLElement>('.literal-annotation-picker')!).getByRole('option', { name: /^resource,/ }));

		expect(within(row).queryByLabelText('Value 1')).toBeNull();
		expect(pillsOf(row)).toEqual(['ex:Tree']);
		expect(document.activeElement).toBe(within(row).getByLabelText('New value'));

		await leaveList();

		expect(host.submitted[0].operations[0]).toMatchObject({ values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Tree`) }] });
	});

	it('lets a type that just appeared under the pointer take no click until the pointer has moved away and a moment has passed', async () => {
		await renderList(MIXED);

		const row = rows()[0];
		const input = within(row).getByLabelText('New value');

		await userEvent.click(input);
		await userEvent.keyboard('Oak');

		const marker = within(row).getByRole('button', { name: 'New value resource, change' });

		// It looks the same, but the pointer goes through it to the text.
		expect(marker.classList.contains('is-guarded')).toBe(true);
		expect(getComputedStyle(marker).pointerEvents).toBe('none');

		await new Promise(resolve => setTimeout(resolve, 450));

		// The moment has passed, but the pointer has not moved away.
		expect(marker.classList.contains('is-guarded')).toBe(true);

		await userEvent.hover(row.querySelector<HTMLElement>('.statement-predicate')!);

		expect(marker.classList.contains('is-guarded')).toBe(false);

		await userEvent.click(marker);

		expect(row.querySelector('.literal-annotation-picker')).not.toBeNull();
	});

	it('guards no annotation shown at rest, and leaves the keyboard unguarded', async () => {
		await renderList(MIXED);

		const row = rows()[0];

		await userEvent.click(within(row).getByLabelText('Value 1'));

		expect(within(row).getByRole('button', { name: 'Datatype string, change' }).classList.contains('is-guarded')).toBe(true);

		await userEvent.click(within(rows()[0]).getByLabelText('New value'));
		await userEvent.keyboard('"42');

		// Tab accepts the suggestion that just appeared at once.
		expect(within(row).getByRole('button', { name: 'Suggested datatype integer, accept' }).classList.contains('is-guarded')).toBe(true);

		await userEvent.keyboard('{Tab}');

		expect(within(row).getByRole('button', { name: 'Datatype integer, change' }).classList.contains('is-guarded')).toBe(false);
	});


});

describe('StatementList, asking for a value in a browser', () => {
	it('shows no hint in the input of a row of inferred values only, which a click on its box reaches', async () => {
		const inferred = { ...createIriView('ex:Agreement', 'Agreement'), editable: false, inferred: true };
		const property = createProperty('rdfs:subClassOf', [inferred]);

		await renderList(createTestCardBody([{ ...property, predicate: { ...property.predicate, editable: false } }]));

		const box = rows()[0].querySelector<HTMLElement>('.resource-values')!;
		const field = box.querySelector<HTMLElement>('.combobox > .input-field')!;
		const bounds = box.getBoundingClientRect();

		expect((field as unknown as { placeholder: string }).placeholder).toBe('');

		await userEvent.click(box, { position: { x: bounds.width - 10, y: bounds.height / 2 } });

		expect(document.activeElement).toBe(field);
	});

	it('keeps the input of a further resource on the line of the pills at rest, though the pills leave it less than the room to type into', async () => {
		await renderList(withAnchors(createTestCardBody([createProperty('ex:onProperty', [createIriView('ex:magnitude', 'has a magnitude with a rather long label')])])), [], RESOURCES, 420);

		const box = rows()[0].querySelector<HTMLElement>('.resource-values')!;
		const pill = box.querySelector('.resource-value')!.getBoundingClientRect();
		const input = box.querySelector(':scope > .combobox')!.getBoundingClientRect();

		expect(box.getBoundingClientRect().width - pill.width).toBeLessThan(160);
		expect(Math.round(input.top)).toBeLessThan(Math.round(pill.bottom));
	});

	it('shows no line under the card of a node in a list while the focus is in that card', async () => {
		const node = RdfDataFactory.blankNode('restriction');
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')]), createProperty('ex:onProperty', [createIriView('ex:p', 'p')])] });
		const list = createListView(500, [createIriView('ex:Agreement', 'Agreement'), { term: node, editable: true, nested: { term: node, propertyCount: 2 } }]);

		await renderList(createTestCardBody([createProperty('ex:intersectionOf', [list])]), [nodeCardBody]);

		const box = document.querySelector<HTMLElement>('.list-value-field .resource-values')!;
		const card = box.querySelector<HTMLElement>('.resource-values-block')!;

		const expand = within(card).queryByRole('button', { name: 'Expand' });

		if (expand) {
			await userEvent.click(expand);
		}

		await userEvent.click(card.querySelector<HTMLElement>('.statement-line.is-card-header .resource-values')!);

		expect(card.contains(document.activeElement)).toBe(true);
		expect(Math.round(box.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom)).toBeLessThan(10);
	});

	it('shows no line for a further value under a literal while the literal has the focus', async () => {
		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')])])));

		const row = rows()[0];
		const height = row.getBoundingClientRect().height;

		await userEvent.click(within(row).getByLabelText('Value 1'));

		expect(row.getBoundingClientRect().height).toBe(height);
	});
});

describe('StatementList, editing the items of a list in a browser', () => {
	it('frames in the focus colour only the field with the focus in the nested card of an item, not the other fields of the card nor the box of the list', async () => {
		const node = RdfDataFactory.blankNode('restriction');
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')]), createProperty('ex:note', [createLiteralView('n')]), createProperty('ex:onProperty', [createIriView('ex:p', 'p')])] });
		const list = createListView(500, [createIriView('ex:Agreement', 'Agreement'), { term: node, editable: true, nested: { term: node, propertyCount: 3 } }]);

		await renderList(createTestCardBody([createProperty('ex:intersectionOf', [list])]), [nodeCardBody]);

		const card = document.querySelector<HTMLElement>('.list-value-field .resource-card.is-nested')!;
		const expand = within(card).queryByRole('button', { name: 'Expand' });

		if (expand) {
			await userEvent.click(expand);
		}

		const accentOf = (element: Element): string => getComputedStyle(element).outlineStyle;
		const typeBox = card.querySelector<HTMLElement>('.statement-line.is-card-header .resource-values')!;

		await userEvent.click(typeBox);

		const others = Array.from(card.querySelectorAll(':is(.input-field:not(.is-new), .resource-values)')).filter(field => field !== typeBox && !typeBox.contains(field));

		expect(accentOf(typeBox)).toBe('solid');
		expect(others.length).toBeGreaterThan(0);
		expect(others.map(accentOf)).toEqual(others.map(() => 'none'));
		expect(accentOf(document.querySelector('.list-value-field > .resource-values')!)).toBe('none');
	});

	it('puts the input of the list after an item a click lands after, where a typed item goes in and Backspace removes the item before it', async () => {
		const node = RdfDataFactory.blankNode('restriction');
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')]), createProperty('ex:onProperty', [createIriView('ex:p', 'p')])] });
		const list = createListView(500, [createIriView('ex:Agreement', 'Agreement'), { term: node, editable: true, nested: { term: node, propertyCount: 2 } }]);
		const { host } = await renderList(createTestCardBody([createProperty('ex:intersectionOf', [list])]), [nodeCardBody]);
		const box = document.querySelector<HTMLElement>('.list-value-field .resource-values')!;
		const agreement = within(box).getByText('Agreement').closest<HTMLElement>('.resource-value')!.getBoundingClientRect();
		const bounds = box.getBoundingClientRect();
		const field = box.querySelector<HTMLElement>(':scope > .combobox')!;
		const intersectionOf = `${EXAMPLE_NAMESPACE}intersectionOf`;

		// A click on the free room after Agreement, above the card of the node, puts the input there.
		await userEvent.click(box, { position: { x: bounds.width - 10, y: agreement.top - bounds.top + agreement.height / 2 } });

		expect(box.contains(document.activeElement)).toBe(true);
		expect(Math.round(field.getBoundingClientRect().top)).toBeLessThan(Math.round(box.querySelector('.resource-values-block')!.getBoundingClientRect().top));

		await userEvent.keyboard('ex:Account{Enter}');
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: intersectionOf, values: [{ kind: 'list', items: [{ kind: 'existing', anchor: 510 }, { kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Account`) }, { kind: 'existing', anchor: 520 }] }] }]);
	});

	it('selects each item, pills and the card of a node alike, and shows the caret in each gap between them in turn with the arrows', async () => {
		const node = RdfDataFactory.blankNode('restriction');
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')]), createProperty('ex:onProperty', [createIriView('ex:p', 'p')])] });
		const list = createListView(500, [createIriView('ex:Agreement', 'Agreement'), { term: node, editable: true, nested: { term: node, propertyCount: 2 } }]);

		await renderList(createTestCardBody([createProperty('ex:intersectionOf', [list])]), [nodeCardBody]);

		const box = document.querySelector<HTMLElement>('.list-value-field .resource-values')!;
		const agreement = within(box).getByText('Agreement').closest<HTMLElement>('.resource-value')!;
		const block = box.querySelector<HTMLElement>('.resource-values-block')!;
		const input = box.querySelector<HTMLElement>(':scope > .combobox .input-field')!;
		const combobox = box.querySelector<HTMLElement>(':scope > .combobox')!;
		const left = agreement.getBoundingClientRect().left;
		const bounds = box.getBoundingClientRect();
		const inner = (input as unknown as { wrappedElement: HTMLInputElement }).wrappedElement;
		// The gap the caret shows in: before Agreement, between the two, or after the card.
		const gapOf = (): number => {
			if (combobox.getBoundingClientRect().top >= block.getBoundingClientRect().bottom - 1) {
				return 2;
			}

			const caret = inner.getBoundingClientRect().left + parseFloat(getComputedStyle(inner).paddingLeft);

			return caret < agreement.getBoundingClientRect().left ? 0 : 1;
		};

		// A click on the free room after Agreement puts the caret there; the pill stays where it is.
		await userEvent.click(box, { position: { x: bounds.width - 10, y: agreement.getBoundingClientRect().top - bounds.top + 6 } });

		expect(document.activeElement).toBe(input);
		expect(gapOf()).toBe(1);
		expect(agreement.getBoundingClientRect().left).toBe(left);

		// The arrows walk the gaps, and with Shift select the items passed, pills and the card of a node alike.
		const selectedOf = (): HTMLElement[] => Array.from(box.querySelectorAll<HTMLElement>('.is-selected'));
		const steps = [['ArrowRight', 2, []], ['ArrowLeft', 1, []], ['ArrowLeft', 0, []], ['ArrowRight', 1, []], ['Shift>}{ArrowRight}{/Shift', 2, [block]], ['ArrowLeft', 1, []], ['Shift>}{ArrowLeft}{/Shift', 0, [agreement.parentElement]]] as const;

		for (const [key, gap, selected] of steps) {
			await userEvent.keyboard(`{${key}}`);

			expect(document.activeElement).toBe(input);
			expect(selectedOf()).toEqual(selected);

			if (selected.length === 0) {
				expect(gapOf()).toBe(gap);
				expect(combobox.getBoundingClientRect().width).toBeGreaterThan(0);
			}
		}

		// A click on a pill puts the caret beside it, on its nearer side.
		const pill = agreement.getBoundingClientRect();

		await userEvent.click(agreement, { position: { x: pill.width - 4, y: pill.height / 2 } });

		expect(document.activeElement).toBe(input);
		expect(gapOf()).toBe(1);

		await userEvent.click(agreement, { position: { x: 4, y: pill.height / 2 } });

		expect(document.activeElement).toBe(input);
		expect(gapOf()).toBe(0);
	});

	it('leaves the caret as far from a pill after it as from a pill before it, with room for the caret to be drawn', async () => {
		await renderList(createTestCardBody([createProperty('ex:intersectionOf', [createListView(500, [createIriView('ex:Agreement', 'Agreement'), createIriView('ex:Balance', 'Balance')])])]));

		const box = document.querySelector<HTMLElement>('.list-value-field .resource-values')!;
		const agreement = within(box).getByText('Agreement').closest<HTMLElement>('.resource-value')!;
		const inner = (box.querySelector(':scope > .combobox .input-field') as unknown as { wrappedElement: HTMLInputElement }).wrappedElement;
		const caretX = (): number => inner.getBoundingClientRect().left + parseFloat(getComputedStyle(inner).paddingLeft) + parseFloat(getComputedStyle(inner).borderLeftWidth);

		await userEvent.click(agreement);
		await userEvent.keyboard('{ArrowRight}');

		const after = caretX() - agreement.getBoundingClientRect().right;

		await userEvent.keyboard('{ArrowLeft}');

		expect(Math.round(agreement.getBoundingClientRect().left - caretX())).toBe(Math.round(after));
		expect(inner.clientWidth - parseFloat(getComputedStyle(inner).paddingLeft) - parseFloat(getComputedStyle(inner).paddingRight)).toBeGreaterThan(0);
	});

	it('keeps the first item where it is while the input stands before it', async () => {
		await renderList(createTestCardBody([createProperty('ex:intersectionOf', [createListView(500, [createIriView('ex:Agreement', 'Agreement'), createIriView('ex:Balance', 'Balance')])])]));

		const box = document.querySelector<HTMLElement>('.list-value-field .resource-values')!;
		const agreement = within(box).getByText('Agreement').closest<HTMLElement>('.resource-value')!;
		const before = agreement.getBoundingClientRect();

		// ← after the first item puts the input before it.
		await userEvent.click(agreement, { position: { x: before.width - 4, y: before.height / 2 } });
		await userEvent.keyboard('{ArrowLeft}');

		expect(document.activeElement).toBe(box.querySelector(':scope > .combobox .input-field'));
		const inner = (box.querySelector(':scope > .combobox .input-field') as unknown as { wrappedElement: HTMLInputElement }).wrappedElement;

		expect(inner.getBoundingClientRect().left + parseFloat(getComputedStyle(inner).paddingLeft)).toBeLessThan(agreement.getBoundingClientRect().left);
		expect(agreement.getBoundingClientRect().left - before.left).toBeLessThan(24);
		expect(Math.round(agreement.getBoundingClientRect().top)).toBe(Math.round(before.top));
	});

	it.each([
		['{Backspace}', 'the item before it', [520]],
		['{Delete}{Delete}', 'the card of the node after it, which the first press selects', [510]]
	] as const)('removes by %s %s, with the input of the list put after the first item by a click', async (keys, _what, kept) => {
		const node = RdfDataFactory.blankNode('restriction');
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')]), createProperty('ex:onProperty', [createIriView('ex:p', 'p')])] });
		const list = createListView(500, [createIriView('ex:Agreement', 'Agreement'), { term: node, editable: true, nested: { term: node, propertyCount: 2 } }]);
		const { host } = await renderList(createTestCardBody([createProperty('ex:intersectionOf', [list])]), [nodeCardBody]);
		const box = document.querySelector<HTMLElement>('.list-value-field .resource-values')!;
		const agreement = within(box).getByText('Agreement').closest<HTMLElement>('.resource-value')!.getBoundingClientRect();
		const bounds = box.getBoundingClientRect();

		await userEvent.click(box, { position: { x: bounds.width - 10, y: agreement.top - bounds.top + agreement.height / 2 } });
		await userEvent.keyboard(keys);
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${EXAMPLE_NAMESPACE}intersectionOf`, values: [{ kind: 'list', items: kept.map(anchor => ({ kind: 'existing', anchor })) }] }]);
	});
});

describe('StatementList, Ctrl+↑ and Ctrl+↓ through the fields in a browser', () => {
	const restriction = RdfDataFactory.blankNode('restriction');
	const outer = RdfDataFactory.blankNode('class');
	const restrictionCardBody = withAnchors({ subject: restriction, predicates: [createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')]), createProperty('ex:onProperty', [createIriView('ex:hasMagnitude', 'has magnitude')]), createProperty('ex:someValuesFrom', [createIriView('ex:Balance', 'Balance')])] });
	const list = createListView(500, [createIriView('ex:Agreement', 'Agreement'), { term: restriction, editable: true, nested: { term: restriction, propertyCount: 3 } }]);
	const outerCardBody = withAnchors({ subject: outer, predicates: [createProperty('rdf:type', [createIriView('owl:Class', 'Class')]), createProperty('rdfs:subClassOf', [createIriView('ex:Agreement', 'Agreement')]), createProperty('ex:intersectionOf', [list])] });
	const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')]), createProperty('ex:equivalentClass', [{ term: outer, editable: true, nested: { term: outer, propertyCount: 3 } }])]));

	/**
	 * Render the card of the screenshot: a class whose equivalent class is a nested card, which holds
	 * the nested card of a restriction in a list, both expanded.
	 */
	async function renderNestedCards(): Promise<void> {
		await renderList(cardBody, [outerCardBody, restrictionCardBody]);

		for (const name of ['Class', 'Restriction']) {
			await expect.poll(() => within(document.body).queryAllByRole('button', { name: 'Expand' }).length).toBeGreaterThan(0);
			await userEvent.click(within(document.body).getAllByRole('button', { name: 'Expand' })[0]);
			await expect.poll(() => document.querySelector(`.resource-card.is-nested .is-card-header .resource-value[aria-label*="${name}"], .resource-card.is-nested .is-card-header`)).not.toBeNull();
		}

		await expect.poll(() => document.querySelectorAll('.resource-card.is-nested .add-property-row').length).toBe(2);
	}

	/**
	 * Where the focus stands, told so the walk can be compared: the row and the caret of a box, the
	 * text of a literal, the predicate of a row, the card of an Add property row or a comment.
	 */
	function focusedStop(): string {
		const active = document.activeElement!;
		const rowLabel = active.closest('.statement-line')?.getAttribute('aria-label');
		const box = active.closest<HTMLElement>('.resource-values');

		if (active.closest('.add-property-row')) {
			return `add ${active.closest<HTMLElement>('.resource-card.is-nested')?.dataset.resourceId ?? 'card'}`;
		}

		if (active.closest('.statement-predicate')) {
			return `predicate ${active.closest('.statement-predicate')!.textContent === 'type' ? 'type' : rowLabel}`;
		}

		if (box?.querySelector(':scope > .combobox')?.contains(active)) {
			return `${rowLabel} @${box.dataset.caret}`;
		}

		if (active.classList.contains('comment-body')) {
			return `comment ${active.textContent}`;
		}

		if (active.classList.contains('nested-card-chevron')) {
			return `chevron ${active.getAttribute('aria-expanded') === 'true' ? 'expanded' : 'collapsed'}`;
		}

		return `${rowLabel} ${(active as HTMLTextAreaElement).value}`;
	}

	/**
	 * Run a command a number of times, telling where the focus stands after each.
	 */
	async function walk(command: 'focusNextRow' | 'focusPreviousRow' | 'focusAfterNestedCard' | 'focusBeforeNestedCard' | 'focusNextCell' | 'focusPreviousCell', times: number): Promise<string[]> {
		const stops: string[] = [];

		for (let step = 0; step < times; step++) {
			await runCommand(command);
			stops.push(focusedStop());
		}

		return stops;
	}

	const valueWalk = [
		'Type @1',
		'rdfs:subClassOf @1',
		'ex:intersectionOf @1',
		'Type @1',
		'ex:onProperty @1',
		'ex:someValuesFrom @1',
		'add _:restriction',
		'ex:intersectionOf @2',
		'add _:class',
		'ex:equivalentClass @1',
		'add card'
	];

	it('goes down through the values into the nested cards, stopping at the end of a line of pills before a card and after it, and back up the same way', async () => {
		await renderNestedCards();
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));

		expect(await walk('focusNextRow', valueWalk.length + 1)).toEqual([...valueWalk, 'add card']);
		expect(await walk('focusPreviousRow', valueWalk.length)).toEqual([...valueWalk.slice(0, -1).reverse(), 'rdfs:label Tree']);
	});

	it('goes down through the predicates into the nested cards, stopping at the type of a card, which only reads, and at the Add property rows', async () => {
		await renderNestedCards();
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await runCommand('renameProperty');

		expect(focusedStop()).toBe('predicate rdfs:label');
		expect(await walk('focusNextRow', 5)).toEqual(['predicate ex:equivalentClass', 'predicate type', 'predicate rdfs:subClassOf', 'predicate ex:intersectionOf', 'predicate type']);

		// The type takes no key.
		await userEvent.keyboard('x');

		expect(document.activeElement?.textContent).toBe('type');
		expect(await walk('focusNextRow', 4)).toEqual(['predicate ex:onProperty', 'predicate ex:someValuesFrom', 'add _:restriction', 'add _:class']);
	});

	it('leaves a nested card by Ctrl+Shift+↓ and Ctrl+Shift+↑, one card a press, and keeps the focus in a card that is not nested', async () => {
		await renderNestedCards();
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await walk('focusNextRow', 6);

		expect(focusedStop()).toBe('ex:someValuesFrom @1');
		expect(await walk('focusAfterNestedCard', 2)).toEqual(['ex:intersectionOf @2', 'ex:equivalentClass @1']);

		await walk('focusPreviousRow', 4);

		expect(focusedStop()).toBe('ex:someValuesFrom @1');
		expect(await walk('focusBeforeNestedCard', 2)).toEqual(['ex:intersectionOf @1', 'rdfs:label Tree']);
		expect(await walk('focusBeforeNestedCard', 1)).toEqual(['rdfs:label Tree']);
	});

	it('gives each Add property row a field of one line box, the row ending a nested card at once and a card after some room', async () => {
		await renderNestedCards();

		const restrictionCard = document.querySelector<HTMLElement>('.resource-card.is-nested[data-resource-id="_:restriction"]')!;
		const nestedField = restrictionCard.querySelector<HTMLElement>(':scope > .statement-list > .add-property-row vscode-textfield')!;
		const cardField = document.querySelector<HTMLElement>('.resource-card-body > .statement-list > .add-property-row vscode-textfield')!;
		const card = cardField.closest<HTMLElement>('.resource-card-body')!.closest<HTMLElement>('.resource-card')!;

		expect(nestedField.getBoundingClientRect().height).toBeCloseTo(parseFloat(getComputedStyle(nestedField).getPropertyValue('--line-box')), 0);

		// The rows are as high; the nested card ends with its row, a card keeps some room after it.
		const nestedRow = nestedField.closest<HTMLElement>('.add-property-row')!.getBoundingClientRect();
		const cardRow = cardField.closest<HTMLElement>('.add-property-row')!.getBoundingClientRect();

		expect(cardRow.height).toBe(nestedRow.height);
		expect(Math.round(restrictionCard.getBoundingClientRect().bottom - nestedRow.bottom)).toBe(0);
		expect(Math.round(card.getBoundingClientRect().bottom - cardRow.bottom)).toBe(8);

		// With the focus, the underline of the field of the card shows over the border of the card.
		const field = cardField.getBoundingClientRect();

		cardField.focus();

		expect(document.elementFromPoint(field.left + field.width / 2, field.bottom - 0.5)).toBe(cardField);
	});

	it('highlights the line over an Add property row as the line of the row before it, while the grip of that row has the pointer', async () => {
		await renderNestedCards();

		const lastRow = document.querySelector<HTMLElement>('.resource-card-body > .statement-list > .add-property-row')!.previousElementSibling as HTMLElement;
		const grip = lastRow.querySelector<HTMLElement>(':scope > .row-gutter > .row-grip')!;

		expect(lastRow.getAttribute('aria-label')).toBe('ex:equivalentClass');

		await userEvent.hover(lastRow.querySelector<HTMLElement>(':scope > .statement-cells > .statement-predicate')!);
		await expect.poll(() => getComputedStyle(grip).visibility).toBe('visible');
		await userEvent.hover(grip);

		expect(getComputedStyle(lastRow, '::after').borderBottomStyle).toBe('solid');
	});

	it('draws the line over an Add property row itself after a comment that ends the card', async () => {
		await renderList({ ...withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')])])), endComments: ['the end'] });

		expect(getComputedStyle(document.querySelector('.resource-card-body > .statement-list > .add-property-row')!, '::before').borderTopStyle).toBe('dotted');
	});

	it('shows the grips and the ⋮ button of the nested card with the focus only, not those of the rows and cards around it', async () => {
		await renderNestedCards();
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await userEvent.unhover(document.body);
		await walk('focusNextRow', 6);

		const gripOf = (label: string): string => getComputedStyle(document.querySelector(`.statement-line[aria-label="${label}"] > .row-gutter > .row-grip`)!).visibility;
		const menuOf = (id: string): string => getComputedStyle(document.querySelector(`.resource-card.is-nested[data-resource-id="${id}"] > .nested-card-menu > .nested-card-more`)!).opacity;

		expect(focusedStop()).toBe('ex:someValuesFrom @1');
		expect(gripOf('ex:someValuesFrom')).toBe('visible');
		// The grips the focus passed fade out before they are hidden.
		await expect.poll(() => gripOf('ex:intersectionOf')).toBe('hidden');
		await expect.poll(() => gripOf('ex:equivalentClass')).toBe('hidden');
		expect(menuOf('_:restriction')).toBe('1');
		expect(menuOf('_:class')).toBe('0');

		// Out of the card of the restriction, the card around it shows its controls again.
		await walk('focusAfterNestedCard', 1);

		expect(gripOf('ex:intersectionOf')).toBe('visible');
		expect(menuOf('_:class')).toBe('1');
		expect(menuOf('_:restriction')).toBe('0');
	});

	it('stops at the predicate field of a row of nothing but inferred values, set in italics, which shows its caret and takes no typing', async () => {
		const inferred = { ...createIriView('ex:Agreement', 'Agreement'), editable: false, inferred: true };

		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')]), createProperty('rdfs:seeAlso', [inferred]), createProperty('rdfs:comment', [createLiteralView('A tree')])])));
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await runCommand('renameProperty');

		expect(await walk('focusNextRow', 2)).toEqual(['predicate rdfs:seeAlso', 'predicate rdfs:comment']);

		await runCommand('focusPreviousRow');

		const field = document.activeElement as HTMLElement & { value: string };

		expect(field.getAttribute('aria-label')).toBe('Predicate');
		expect(field.getAttribute('aria-readonly')).toBe('true');
		await expect.poll(() => getComputedStyle(field.shadowRoot!.querySelector('input')!).fontStyle).toBe('italic');

		// The field is written as any predicate while it has the focus, and keeps its text.
		const text = field.value;

		await userEvent.keyboard('{Enter}x{Backspace}{Backspace}');

		expect(focusedStop()).toBe('predicate rdfs:seeAlso');
		expect(field.value).toBe(text);
	});

	it('moves between the predicate and the values of a row by Ctrl+← and Ctrl+→, into a nested card the values start with, and Ctrl+↓ goes on in the column moved to', async () => {
		await renderNestedCards();
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));

		expect(await walk('focusPreviousCell', 2)).toEqual(['predicate rdfs:label', 'predicate rdfs:label']);
		expect(await walk('focusNextCell', 2)).toEqual(['rdfs:label Tree', 'rdfs:label Tree']);

		await runCommand('focusPreviousCell');

		expect(await walk('focusNextRow', 1)).toEqual(['predicate ex:equivalentClass']);
		expect(await walk('focusNextCell', 1)).toEqual(['Type @0']);
		expect(await walk('focusPreviousCell', 1)).toEqual(['predicate type']);
		expect(await walk('focusNextRow', 1)).toEqual(['predicate rdfs:subClassOf']);
		expect(await walk('focusNextCell', 1)).toEqual(['rdfs:subClassOf @0']);
		expect(await walk('focusNextRow', 1)).toEqual(['ex:intersectionOf @1']);
	});

	it('folds the innermost card around the focus by Ctrl+Shift+[, and from a card that is collapsed already the card around it, one level a press', async () => {
		await renderNestedCards();
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await walk('focusNextRow', 6);

		const cardOfFocus = (): string | undefined => document.activeElement?.closest<HTMLElement>('.resource-card.is-nested')?.dataset.resourceId;

		expect(focusedStop()).toBe('ex:someValuesFrom @1');

		await runCommand('collapseCard');
		await expect.poll(focusedStop).toBe('chevron collapsed');

		expect(cardOfFocus()).toBe('_:restriction');

		await runCommand('collapseCard');
		await expect.poll(cardOfFocus).toBe('_:class');

		expect(focusedStop()).toBe('chevron collapsed');
		expect(document.querySelectorAll('.resource-card.is-nested .add-property-row')).toHaveLength(0);

		await runCommand('expandCard');

		expect(focusedStop()).toBe('chevron expanded');
		expect(cardOfFocus()).toBe('_:class');
	});

	it('keeps the focus in the Add property row on Ctrl+← and Ctrl+→', async () => {
		await renderNestedCards();
		document.querySelector<HTMLElement>('.resource-card-body > .statement-list > .add-property-row vscode-textfield')!.focus();

		expect(await walk('focusNextCell', 1)).toEqual(['add card']);
		expect(await walk('focusPreviousCell', 1)).toEqual(['add card']);
	});

	it('opens a collapsed nested card by Ctrl+→ on its chevron, which keeps the focus, and goes on to its type and its value, and back by Ctrl+← to the chevron, which closes the card by Ctrl+← once more and then goes on to the predicate of the row around it', async () => {
		await renderList(cardBody, [outerCardBody, restrictionCardBody]);
		await expect.poll(() => within(document.body).queryAllByRole('button', { name: 'Expand' }).length).toBeGreaterThan(0);
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));

		expect(await walk('focusNextRow', 1)).toEqual(['chevron collapsed']);
		expect(await walk('focusNextCell', 4)).toEqual(['chevron expanded', 'predicate type', 'Type @0', 'Type @0']);
		expect(document.querySelectorAll('.resource-card.is-nested .add-property-row')).toHaveLength(1);
		expect(await walk('focusPreviousCell', 2)).toEqual(['predicate type', 'chevron expanded']);
		expect(document.querySelectorAll('.resource-card.is-nested .add-property-row')).toHaveLength(1);
		expect(await walk('focusPreviousCell', 1)).toEqual(['chevron collapsed']);
		expect(document.querySelectorAll('.resource-card.is-nested .add-property-row')).toHaveLength(0);

		// The chevron of the collapsed card stands among the values of the row around it.
		expect(await walk('focusPreviousRow', 1)).toEqual(['rdfs:label Tree']);
		expect(await walk('focusNextRow', 1)).toEqual(['chevron collapsed']);
		expect(await walk('focusPreviousCell', 2)).toEqual(['predicate ex:equivalentClass', 'predicate ex:equivalentClass']);
		expect(await walk('focusNextCell', 1)).toEqual(['chevron collapsed']);
	});

	it('selects a rendered comment in either column without opening it, and goes on in the column it came from', async () => {
		await renderList({ ...withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')])])), endComments: ['the end'] });
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await runCommand('renameProperty');

		expect(await walk('focusNextRow', 2)).toEqual(['comment the end', 'add card']);
		expect(document.querySelector('.comment-field.is-editing')).toBeNull();
		expect(await walk('focusPreviousRow', 2)).toEqual(['comment the end', 'predicate rdfs:label']);
	});
});
