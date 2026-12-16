import { NamedNode } from '@rdfjs/types';
import { describe, expect, it } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';
import { act, fireEvent, render, within } from '@testing-library/react';
import { RDF, RDFS, SKOS, XSD } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createListView, createLiteralView, createProperty, createSampleCardBody, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { createTermOption, createTermSearchStub } from '@src/utilities/mocks/term-search-fixtures';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { ClassExpressionServiceStub } from '@src/utilities/mocks/class-expression-service-stub';
import { PlaceholderRowData, ResourceCardBodyData, ResourceCardHeaderData } from '../form-editor-model';
import { useMenu } from '../hooks/use-menu';
import { ITermSearchService } from '../services/term-search-service.interface';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { handleArrowKey } from './arrow-key-navigation';
import { getValueTextOf, getValueTextSelection } from './value-text-editable';
import { TYPING_REST_MS } from '../hooks/use-write-on-typing-rest';
import { ResourceCardFooter } from './resource-card-footer';
import { ResourceCardTitleBar } from './resource-card-title-bar';
import { StatementList } from './statement-list';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { runFormEditorCommand } from '../hooks/use-form-editor-command';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));
const SAMPLE = withAnchors(createSampleCardBody());
/**
 * The page of the tests has no context bar and no toolbar, which the title bar of a card stays under.
 */
const NO_BARS = { height: 'auto', overflow: 'visible', '--form-context-bar-height': '0px' } as React.CSSProperties;

/**
 * The room before the icon of the type of a card, the gutter before the icon, and the icon of the
 * type with the space after it.
 */
const CARD_ROOM = 8;
const GUTTER = 0;
const TYPE_ICON = 16;
const GUTTER_GAP = TYPE_ICON + 4;

/**
 * Where the text of a card starts, from its left edge: past the room before the icon, the gutter,
 * the icon and the space after it.
 */
const CONTENT_EDGE = CARD_ROOM + GUTTER + GUTTER_GAP;

/**
 * How far a row reaches out before the text edge, and as far past the end of its cells.
 */
const ROW_REACH = 8;

/**
 * The room after the rows of a card, before its edge: none, the reach of a row ending on the edge.
 */
const CARD_END_ROOM = 0;

/**
 * Where the cells of a row end, from the right edge of the card: before the reach of the row and
 * the room after it, under the end of the expander of the card.
 */
const CONTENT_END = CARD_END_ROOM + ROW_REACH;

/**
 * The room the values of a row leave at the end of its cells, for the remove button under the
 * expander and the gap before it, less the inset of the text of a field.
 */
const VALUES_END_ROOM = 20 + 8 - 5;

/**
 * Where the values of a row of a wide card start, from its left edge: past the predicate column
 * and the gap after it.
 */
const VALUE_EDGE = CONTENT_EDGE + 120 + 12;

/**
 * How far the box of a nested card starts before the values it stands among, and the room it keeps
 * inside after its expander and at the end of its rows; and the room before its icon.
 */
const NESTED_EDGE = 4;
const NESTED_ICON_EDGE = 2;

/**
 * Where the text of the IRI in the footer of an expanded card starts: on the content edge, as the
 * rows do.
 */
const IRI_EDGE = CONTENT_EDGE;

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
 * The title bar of an expanded card.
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
 * @param labelPredicates The predicates of labels, most preferred first; none by default.
 */
async function renderList(cardBody: ResourceCardBodyData = SAMPLE, others: ResourceCardBodyData[] = [], resources = RESOURCES, width = 1000, termSearch?: ITermSearchService, labelPredicates?: NamedNode[]) {
	const host = createEditingHostStub();
	const editing = new EditingController(host);
	const dataService = createResourceDataServiceStub([cardBody, ...others]);
	const classExpressions = ClassExpressionServiceStub.of(cardBody, ...others);
	const ui = (current: ResourceCardBodyData) => (
		<div className="form-editor" style={NO_BARS} onKeyDown={event => handleArrowKey(event.nativeEvent)}>
			<FormEditorContext.Provider value={{ readOnly: false, editing, termSearch, namespaces: NAMESPACES, languageTags: {}, resources, classExpressions, labelPredicates }}>
				<article className="resource-card is-expanded" style={{ width }}>
					<ExpandedTitleBar cardHeader={createResourceListItem('Tree', { subject: current.subject })} />
					<div className="resource-card-body">
						<StatementList cardBody={current} dataService={dataService} depth={0} visited={[current.subject]} />
					</div>
					<ResourceCardFooter cardHeader={createResourceListItem('Tree', { subject: current.subject })} />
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

	return { ...result, host, editing, deliver };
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
 * The grip of a row, which shows as the pointer rests on the row.
 * @param row The row.
 * @returns The grip.
 */
async function gripOf(row: HTMLElement): Promise<HTMLElement> {
	await userEvent.hover(row.querySelector<HTMLElement>(':scope > .statement-cells > .statement-predicate')!);

	return row.querySelector<HTMLElement>(':scope > .statement-cells > .row-handle > .row-grip')!;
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
 * Put the focus into the predicate field of a row by a click on its label.
 * @param row The row.
 * @returns The predicate field.
 */
async function focusPredicate(row: HTMLElement): Promise<HTMLElement> {
	const field = within(row).getByLabelText('Predicate');

	await userEvent.click(row.querySelector<HTMLElement>('.statement-predicate')!);
	await expect.poll(() => field.matches(':focus-within') || field.contains(document.activeElement) || document.activeElement === field).toBe(true);

	return field;
}

/**
 * Expand a nested card by its expander and wait for the row of its types.
 * @param card The nested card.
 */
async function expandNestedCard(card: HTMLElement): Promise<void> {
	await userEvent.click(within(card).getByRole('button', { name: 'Expand' }));
	await expect.poll(() => card.querySelector(':scope > .statement-list > .is-types-row')).not.toBeNull();
}

/**
 * The editor of the resources of a row, not of a row nested in it.
 * @param row The row.
 * @returns The editor.
 */
function valuesOf(row: HTMLElement): HTMLElement {
	return row.querySelector<HTMLElement>(':scope > .statement-cells > .statement-values > .statement-value > .value-text-editor')!;
}

/**
 * The text of the resources of a row, its lines joined by line ends.
 * @param row The row.
 * @returns The text.
 */
function valueTextOf(row: HTMLElement): string {
	return Array.from(valuesOf(row).querySelectorAll('.value-text-line')).map(line => line.textContent).join('\n');
}

describe('StatementList, edited in a browser', () => {
	it('writes an edited literal when the focus is tabbed out of its row', async () => {
		const { host } = await renderList();

		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await userEvent.keyboard('{End}s');
		await leaveList();

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'term', term: RdfDataFactory.literal('Trees', 'en') }] }]);
	});

	it('writes an edited literal once typing rests, keeping the focus in it, but not a literal emptied to be typed anew', async () => {
		const { host } = await renderList();
		const field = within(rows()[0]).getByLabelText('Value 1') as HTMLTextAreaElement;

		await userEvent.click(field);
		await userEvent.keyboard('{End}s');

		expect(host.submitted).toEqual([]);

		await expect.poll(() => host.submitted.length).toBe(1);
		expect(host.submitted[0].operations[0]).toEqual({ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'term', term: RdfDataFactory.literal('Trees', 'en') }] });
		expect(document.activeElement).toBe(field);

		await act(async () => host.settle({ ok: true, version: 2 }));
		await userEvent.keyboard('{Control>}a{/Control}{Backspace}');
		await new Promise(resolve => setTimeout(resolve, TYPING_REST_MS * 2));

		expect(host.submitted).toHaveLength(1);
	});

	it('adds a resource typed after a comma, offering the resources of the workspace for the name at the caret', async () => {
		const resources = [createTermOption(`${EXAMPLE_NAMESPACE}Shrub`, 'Shrub'), createTermOption(`${EXAMPLE_NAMESPACE}Shrubbery`, 'Shrubbery', { source: 'workspace' })];
		const termSearch = createTermSearchStub({ resource: resources });
		const { host } = await renderList(SAMPLE, [], RESOURCES, 1000, termSearch);
		const row = rows()[1];

		await userEvent.click(valuesOf(row));
		await userEvent.keyboard('{End}, shr');

		await expect.poll(() => optionLabelsOf(row)).toEqual(['Shrub', 'Shrubbery']);

		await userEvent.keyboard('{Enter}');

		// The test search names no term in the syntax, so the IRI is written, coloured as a name at once.
		expect(valueTextOf(row)).toBe(`Thing, <${EXAMPLE_NAMESPACE}Shrub> `);
		expect(valuesOf(row).querySelector(`.manchester-entity[data-iri="${EXAMPLE_NAMESPACE}Shrub"]`)?.textContent).toBe(`<${EXAMPLE_NAMESPACE}Shrub>`);

		await userEvent.keyboard('{Enter}');

		await expect.poll(() => host.submitted.length).toBe(1);
		expect(document.activeElement).toBe(valuesOf(row));
		expect(valueTextOf(row)).toBe(`Thing, <${EXAMPLE_NAMESPACE}Shrub>`);
		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: SAMPLE.predicates[2].values[0].anchor }, { kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Shrub`) }] }]);
	});

	it('inserts a resource picked by its label, even where other resources share it, but by its unique name where the label stands for another value of the row', async () => {
		const shrub = createTermOption(`${EXAMPLE_NAMESPACE}Shrub`, 'Shrub', { manchesterName: 'Shrub', manchesterUniqueName: 'ex:Shrub' });
		const otherThing = createTermOption('http://other.org/Thing', 'Thing', { manchesterName: 'Thing', manchesterUniqueName: '<http://other.org/Thing>', source: 'workspace' });
		const termSearch = createTermSearchStub({ resource: [shrub, otherThing] });
		const { host } = await renderList(SAMPLE, [], RESOURCES, 1000, termSearch);
		const row = rows()[1];

		await userEvent.click(valuesOf(row));
		await userEvent.keyboard('{End}, shr');
		await expect.poll(() => optionLabelsOf(row)).toEqual(['Shrub']);
		await userEvent.keyboard('{Enter}');

		// A picked name is written at once, the text staying as it was typed.
		await expect.poll(() => host.submitted.length).toBe(1);
		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: SAMPLE.predicates[2].values[0].anchor }, { kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Shrub`) }] }]);
		expect(valueTextOf(row)).toBe('Thing, Shrub ');

		await userEvent.keyboard(', thi');
		await expect.poll(() => optionLabelsOf(row)).toEqual(['Thing']);
		await userEvent.keyboard('{Enter}');

		expect(valueTextOf(row)).toBe('Thing, Shrub , <http://other.org/Thing> ');
	});

	it('writes the values as a comma ends one, keeping the text and the caret as typed', async () => {
		const { host } = await renderList();
		const row = rows()[1];

		await userEvent.click(valuesOf(row));
		await userEvent.keyboard('{End}, ex:Plant,');

		await expect.poll(() => host.submitted.length).toBe(1);
		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: SAMPLE.predicates[2].values[0].anchor }, { kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`) }] }]);
		expect(valueTextOf(row)).toBe('Thing, ex:Plant,');
		expect(getValueTextSelection(valuesOf(row))?.focus).toBe('Thing, ex:Plant,'.length);
	});

	it('lets Alt+Enter go on up to the form, where its command adds a property, keeping the text typed into the values and breaking no line of a literal', async () => {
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

			await userEvent.click(valuesOf(row));
			await userEvent.keyboard('{End}, ex:Plant{Alt>}{Enter}{/Alt}');

			// The text is kept, and applied once the focus leaves it.
			expect(valueTextOf(row)).toBe('Thing, ex:Plant');
			expect(reached).toEqual([rows()[0].getAttribute('aria-label'), row.getAttribute('aria-label')]);
		} finally {
			document.removeEventListener('keydown', listen);
		}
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

		await userEvent.click(rows()[0].querySelector<HTMLElement>('.statement-predicate')!);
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

it('places the caret by a click and selects a word by a double click, nothing moving as the editor takes the focus', async () => {
		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'Alpha'), createIriView('ex:B', 'Beta')])])));
		const editor = valuesOf(rows()[0]);
		const beta = within(editor).getByText('Beta');
		const before = beta.getBoundingClientRect();

		expect(getComputedStyle(editor).cursor).toBe('text');

		await userEvent.click(beta, { position: { x: 1, y: before.height / 2 } });

		expect(document.activeElement).toBe(editor);
		expect(document.getSelection()?.isCollapsed).toBe(true);
		expect([beta.getBoundingClientRect().left, beta.getBoundingClientRect().top]).toEqual([before.left, before.top]);

		await userEvent.dblClick(beta);

		expect(document.getSelection()?.toString()).toBe('Beta');
	});

	it('frames the line of the caret while the editor has the focus as the box of a literal, with the annotation of the values at its end, and none at rest', async () => {
		await renderList(withAnchors(createTestCardBody([
			createProperty('rdfs:label', [createLiteralView('Tree', 'en')]),
			createProperty('rdfs:seeAlso', [createIriView('ex:A', 'Alpha'), createIriView('ex:B', 'Beta')])
		])));
		const editor = valuesOf(rows()[1]);
		const annotation = rows()[1].querySelector<HTMLElement>('.is-value-text-annotation')!;

		expect(editor.querySelector('.is-current')).toBeNull();
		expect(getComputedStyle(annotation).visibility).toBe('hidden');

		await userEvent.click(within(editor).getByText('Beta'));

		const line = editor.querySelector<HTMLElement>('.value-text-line.is-current')!.getBoundingClientRect();
		const box = rows()[0].querySelector('.literal-field-box')!.getBoundingClientRect();
		const literalAnnotation = within(rows()[0]).getByRole('button', { name: 'Language en, change' }).getBoundingClientRect();

		expect(getComputedStyle(editor.querySelector('.is-current')!).borderTopColor).not.toBe('rgba(0, 0, 0, 0)');
		expect(getComputedStyle(annotation).visibility).toBe('visible');
		// The frame starts and ends where the box of a literal does, its text where the text of the literal stands, and the annotation as far from its end.
		expect(Math.round(line.left)).toBe(Math.round(box.left));
		expect(Math.round(line.right)).toBe(Math.round(box.right));
		expect(line.height).toBeCloseTo(box.height, 1);
		expect(Math.round(line.top - rows()[1].getBoundingClientRect().top)).toBe(Math.round(box.top - rows()[0].getBoundingClientRect().top));
		expect(Math.round(annotation.getBoundingClientRect().top - line.top)).toBe(Math.round(literalAnnotation.top - box.top));
		expect(Math.round(within(editor).getByText('Alpha').getBoundingClientRect().left)).toBe(Math.round(rows()[0].querySelector('.literal-field-text')!.getBoundingClientRect().left));
		expect(Math.round(line.right - annotation.getBoundingClientRect().right)).toBe(Math.round(box.right - literalAnnotation.right));
		expect(annotation.getBoundingClientRect().top).toBeGreaterThanOrEqual(line.top);
		expect(annotation.getBoundingClientRect().bottom).toBeLessThanOrEqual(line.bottom);

		await leaveList();

		expect(editor.querySelector('.is-current')).toBeNull();
	});

	it('stands the lines of the values of one row close together, the room above and under the text belonging to the first and the last line', () => {
		render(
			<div className="form-editor" style={NO_BARS}>
				<div className="resource-card" style={{ width: 600 }}>
					<div className="statement-cells">
						<span className="statement-values">
							<div className="value-text value-text-editor">
								<div className="value-text-line">ex:A and ex:B,</div>
								<div className="value-text-line">ex:C</div>
							</div>
						</span>
					</div>
				</div>
			</div>
		);

		const lines = Array.from(document.querySelectorAll<HTMLElement>('.value-text-line'));
		// The line of text inside each line: its box less its border and padding.
		const textBoxOf = (line: HTMLElement): { top: number; bottom: number } => {
			const style = getComputedStyle(line);
			const box = line.getBoundingClientRect();

			return {
				top: box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop),
				bottom: box.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom)
			};
		};
		const [first, second] = lines.map(textBoxOf);
		const [firstLine, secondLine] = lines.map(line => line.getBoundingClientRect());

		expect(second.top - first.bottom).toBeCloseTo(2, 1);
		expect(first.top - firstLine.top).toBeCloseTo(secondLine.bottom - second.bottom, 1);
		expect(first.top - firstLine.top).toBeGreaterThan(2);
	});

	it('shows the resources the reasoner infers after the values on their line, which the caret stays before and Backspace does not remove', async () => {
		await renderList(withAnchors(createTestCardBody([
			createProperty('rdfs:seeAlso', [createIriView('ex:A', 'Alpha'), { ...createIriView('ex:B', 'Beta'), editable: false, inferred: true }])
		])));
		const editor = valuesOf(rows()[0]);
		const inferred = editor.querySelector<HTMLElement>('.value-text-inferred')!;

		expect(editor.querySelectorAll('.value-text-line')).toHaveLength(1);
		expect(inferred.textContent).toBe(', Beta');
		expect(inferred.querySelector('.manchester-entity')?.textContent).toBe('Beta');
		expect(Math.round(within(editor).getByText('Beta').getBoundingClientRect().top)).toBe(Math.round(within(editor).getByText('Alpha').getBoundingClientRect().top));

		await userEvent.click(within(editor).getByText('Alpha'));
		await userEvent.keyboard('{End}{Backspace}');

		expect(getValueTextOf(editor)).toBe('Alph');
		expect(editor.querySelector('.value-text-inferred')?.textContent).toBe(', Beta');

		await userEvent.keyboard('a, ex:C');

		expect(getValueTextOf(editor)).toBe('Alpha, ex:C');
		expect(getValueTextSelection(editor)?.focus).toBe('Alpha, ex:C'.length);
		expect(editor.querySelector('.value-text-inferred')?.textContent).toBe(', Beta');
	});

	it('turns the value at the caret into a literal with the annotation picker, as a literal turns into a resource, the rest of the text staying', async () => {
		const { host } = await renderList();
		const row = rows()[1];

		await userEvent.click(valuesOf(row));
		await userEvent.keyboard('{End}, Oak tree{ArrowLeft}');
		await userEvent.click(within(row).getByRole('button', { name: 'Resource, change' }));

		const picker = row.querySelector<HTMLElement>('.literal-annotation-picker')!;

		expect(activeCodeOf(row)).toBe('resource');

		// The annotation stays at the end of the line of the caret while the picker under it has the focus.
		const annotation = row.querySelector<HTMLElement>('.is-value-text-annotation')!.getBoundingClientRect();

		expect(Math.round(picker.getBoundingClientRect().right)).toBe(Math.round(annotation.right));
		expect(annotation.left).toBeGreaterThan(valuesOf(row).getBoundingClientRect().left + valuesOf(row).getBoundingClientRect().width / 2);

		await userEvent.click(within(picker).getByRole('tab', { name: 'Language' }));
		await userEvent.click(within(picker).getByRole('option', { name: /^en,/ }));

		await expect.poll(() => document.activeElement?.matches('.literal-field-input') && row.contains(document.activeElement)).toBe(true);
		expect(valueTextOf(row)).toBe('Thing');
		expect((document.activeElement as HTMLTextAreaElement).value).toBe('Oak tree');

		await leaveList();

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: SAMPLE.predicates[2].values[0].anchor }, { kind: 'term', term: RdfDataFactory.literal('Oak tree', 'en') }] }]);
	});

	it('opens the annotation picker of the values with Ctrl+., and gives the focus back with the caret where it stood once it closes', async () => {
		await renderList();

		const row = rows()[1];
		const editor = valuesOf(row);

		await userEvent.click(editor);
		await userEvent.keyboard('{End}{ArrowLeft}{ArrowLeft}');
		await runCommand('openAnnotationPicker');

		expect(row.querySelector('.literal-annotation-picker')).not.toBeNull();

		await userEvent.keyboard('{Escape}');

		expect(row.querySelector('.literal-annotation-picker')).toBeNull();
		expect(document.activeElement).toBe(editor);
		expect(document.getSelection()?.focusOffset).toBe(3);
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

	it('offers the datatypes relevant to the statement of a literal first, with their marks, and asks for its languages', async () => {
		const geo = 'http://www.opengis.net/ont/geosparql#';
		const wktLiteral = createTermOption(`${geo}wktLiteral`, 'wkt literal', { prefixedName: 'geo:wktLiteral', source: 'workspace', relevance: 'used', usageCount: 3 });
		const termSearch = createTermSearchStub({ datatype: [wktLiteral, createTermOption(XSD.integer, 'integer', { source: 'workspace' })] }, ['fr']);
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:location', [{ term: RdfDataFactory.literal('POINT(1 2)'), editable: true }])]));
		const statement = { subject: TEST_SUBJECT, predicate: `${EXAMPLE_NAMESPACE}location` };

		await renderList(cardBody, [], RESOURCES, 1000, termSearch);
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await pressFreshAnnotation(within(rows()[0]).getByRole('button', { name: 'Datatype string, change' }));
		await expect.poll(() => codesOf(rows()[0]).slice(0, 2)).toEqual(['geo:wktLiteral', 'string']);

		expect(rows()[0].querySelector('.literal-annotation-picker-item .combobox-option-marks')?.textContent).toBe('3×');
		expect(termSearch.searchStatements[termSearch.searchStatements.length - 1]).toEqual(statement);
		expect(termSearch.languageStatements).toEqual([statement]);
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

it('moves from the start of the text of the values to the predicate of its row by ←, which moves the caret within the text', async () => {
		await renderList();

		const row = rows()[1];
		const editor = valuesOf(row);

		await userEvent.click(editor);
		await userEvent.keyboard('{Home}{ArrowRight}{ArrowLeft}');

		expect(document.activeElement).toBe(editor);

		await userEvent.keyboard('{ArrowLeft}');

		expect(row.querySelector('.statement-predicate')?.contains(document.activeElement)).toBe(true);
	});

	it('shows why a number does not fit its datatype under the value, its annotation and frame in the colour of errors, and writes nothing', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:count', [{ term: RdfDataFactory.literal('42', RdfDataFactory.namedNode(XSD.integer)), editable: true }])]));
		const { host } = await renderList(cardBody);
		const field = within(rows()[0]).getByLabelText('Value 1');

		await userEvent.click(field);
		await userEvent.keyboard('{End}.5');
		await runCommand('insertBelow');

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
		expect(count.querySelector('.literal-field .literal-field-annotation')).toBeNull();

		await userEvent.click(within(count).getByLabelText('Value 1'));

		expect(count.querySelector('.literal-field .literal-field-annotation')?.textContent).toMatch(/integer/);

		await userEvent.click(document.querySelector<HTMLElement>('.outside')!);

		expect(count.querySelector('.literal-field .literal-field-annotation')).toBeNull();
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

		await runCommand('insertBelow');

		expect(document.activeElement).toBe(valuesOf(rows()[0]));
		expect(host.submitted[0].operations[0]).toEqual({ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'term', term: RdfDataFactory.literal('Tree\ntop\nend', 'en') }] });

		await userEvent.click(field);
		await userEvent.keyboard('{Control>}a{/Control}{Backspace}{Backspace}');

		expect(within(rows()[0]).queryByLabelText('Value 1')).toBeNull();
		expect(document.activeElement).toBe(valuesOf(rows()[0]));
	});

	it('draws no box around a field at rest, a fill framed in the colour of the border of an input when pointed at and a frame in the focus colour over the fill with the focus, the field one line box high on the first line of its row, its text off its edges, moving nothing', async () => {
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

		expect(fill()).toBe(getComputedStyle(field).getPropertyValue('--form-cell-hover').trim());
		expect(getComputedStyle(field).outlineStyle).toBe('solid');

		const hoverFrame = getComputedStyle(field).outlineColor;

		expect(place()).toBe(atRest);

		await userEvent.click(field);

		expect(getComputedStyle(field).outlineStyle).toBe('solid');
		expect(getComputedStyle(field).outlineColor).not.toBe(hoverFrame);
		expect(fill()).toBe(getComputedStyle(field).getPropertyValue('--form-field-focus-background').trim());
		expect(place()).toBe(atRest);

		const inset = parseFloat(getComputedStyle(field).getPropertyValue('--form-field-text-inset'));

		expect(input.getBoundingClientRect().left - field.getBoundingClientRect().left).toBeCloseTo(inset, 0);
		expect(field.getBoundingClientRect().right - input.getBoundingClientRect().right).toBeCloseTo(inset, 0);
		// The field ends before the column of the remove button at the end of its row.
		expect(field.getBoundingClientRect().right).toBeCloseTo(row.querySelector('.statement-cells')!.getBoundingClientRect().right - VALUES_END_ROOM, 0);

		// The field of the predicate meets the field of the value, with no gap between them, its text kept off the value.
		const predicate = row.querySelector<HTMLElement>('.statement-predicate vscode-textfield')!;
		const predicateInput = predicate.shadowRoot!.querySelector('input')!;

		expect(predicate.getBoundingClientRect().right).toBeCloseTo(field.getBoundingClientRect().left, 0);
		expect(parseFloat(getComputedStyle(predicateInput).paddingRight)).toBeGreaterThan(0);
	});

	it('lays a row out from the reach before the text edge to the end of the row, with no line under it', async () => {
		await renderList();

		const card = document.querySelector<HTMLElement>('.resource-card')!;
		const left = card.getBoundingClientRect().left;
		const right = card.getBoundingClientRect().right;
		const cells = rows()[0].querySelector('.statement-cells')!.getBoundingClientRect();

		expect(Math.round(cells.left - left)).toBe(CONTENT_EDGE);
		expect(Math.round(right - cells.right)).toBe(CONTENT_END);

		const row = rows()[0].getBoundingClientRect();

		expect(getComputedStyle(rows()[0], '::after').borderBottomStyle).not.toBe('dotted');
		expect(Math.round(row.left - left)).toBe(CONTENT_EDGE - ROW_REACH);
		expect(Math.round(right - row.right)).toBe(CARD_END_ROOM);
		// The gutter is the column of the icon of the card, the cells reach the end of the row but for its reach.
		const gutter = rows()[0].querySelector(':scope > .row-gutter.is-start')!.getBoundingClientRect();

		expect(Math.round(gutter.left - left)).toBe(CARD_ROOM + GUTTER);
		expect(Math.round(gutter.width)).toBe(TYPE_ICON);
		expect(Math.round(row.right - cells.right)).toBe(ROW_REACH);
	});

	it('leaves the focus where the user put it when the edit of the row left is applied', async () => {
		const { host, deliver } = await renderList();

		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await userEvent.keyboard('{End}s');
		await userEvent.click(valuesOf(rows()[1]));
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
		await expect.poll(() => document.activeElement).toBe(valuesOf(row));

		// The text shows no placeholder.
		expect(valuesOf(row).getAttribute('data-placeholder')).toBeNull();

		await userEvent.keyboard('ex:Plant');
		await leaveList();
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`) }] }]);
	});

	it('frames the line of the caret again, with the kind of the values at its end, when the focus comes back to the values with the caret where it stood', async () => {
		const termSearch = createTermSearchStub({}, [], { [RDFS.seeAlso]: { type: 'resource', source: 'propertyType' } });

		await renderList(SAMPLE, [], RESOURCES, 1000, termSearch);
		await userEvent.click(lastAddProperty());
		await userEvent.keyboard('rdfs:seeAlso');
		await expect.poll(() => document.activeElement).toBe(within(rows()[2]).getByLabelText('Predicate'));
		await userEvent.keyboard('{Enter}');

		const values = valuesOf(rows()[2]);

		await expect.poll(() => document.activeElement).toBe(values);

		// Going to another part of VS Code and back moves the focus, but not the caret.
		values.blur();
		values.focus();

		const line = values.querySelector('.value-text-line')!;
		const hint = rows()[2].querySelector('.is-value-text-annotation')!;

		expect(line.classList.contains('is-current')).toBe(true);
		expect(getComputedStyle(hint).visibility).toBe('visible');
		expect(line.getBoundingClientRect().right - hint.getBoundingClientRect().right).toBeLessThan(10);
	});

	it('offers only the relevant predicates in the row Add property opens, required first and marked, and the others where none matches', async () => {
		const required = createTermOption(`${EXAMPLE_NAMESPACE}name`, 'name', { prefixedName: 'ex:name', relevance: 'required', cardinality: { min: 1, max: 1 } });
		const used = createTermOption(`${EXAMPLE_NAMESPACE}note`, 'note', { prefixedName: 'ex:note', relevance: 'used', usageCount: 4 });
		const general = createTermOption(`${EXAMPLE_NAMESPACE}comment`, 'comment', { prefixedName: 'ex:comment', relevance: 'general' });
		const termSearch = createTermSearchStub({ predicate: [general, used, required] });

		await renderList(SAMPLE, [], RESOURCES, 1000, termSearch);
		await userEvent.click(lastAddProperty());
		await runCommand('insertBelow');

		const row = rows()[2];
		const shownOptions = (): string[] => Array.from(row.querySelectorAll('.combobox-option')).map(option => `${option.querySelector('.combobox-option-label')?.textContent} ${option.querySelector('.combobox-option-marks')?.textContent ?? ''}`.trim());

		await expect.poll(shownOptions).toEqual(['name required1..1', 'note 4×']);

		await userEvent.keyboard('comm');
		await expect.poll(shownOptions).toEqual(['comment']);
	});

	it('offers the predicates of the workspace in the row Add property opens, which takes a value once one is picked', async () => {
		const skos = 'http://www.w3.org/2004/02/skos/core#';
		const prefLabel = createTermOption(`${skos}prefLabel`, 'preferred label', { prefixedName: 'skos:prefLabel', source: 'workspace', missingPrefix: { prefix: 'skos', namespace: skos } });
		const termSearch = createTermSearchStub({ predicate: [prefLabel] });
		const { searched } = termSearch;
		const { host } = await renderList(SAMPLE, [], RESOURCES, 1000, termSearch);

		// The key of an insert opens an empty row from the Add property row.
		await userEvent.click(lastAddProperty());
		await runCommand('insertBelow');

		const row = rows()[2];
		const value = valuesOf(row);

		await expect.poll(() => within(row).queryByRole('option', { name: /preferred label/ })).not.toBeNull();
		expect(value.getAttribute('data-placeholder')).toBe('Pick a property first');
		expect(value.getAttribute('aria-readonly')).toBe('true');

		await userEvent.keyboard('pref');
		await expect.poll(() => searched[searched.length - 1]).toBe('pref');
		await userEvent.click(within(row).getByRole('option', { name: /preferred label/ }));

		// The pick goes on to the value, and the field shows the label of the predicate.
		await expect.poll(() => document.activeElement).toBe(valuesOf(row));
		expect((within(row).getByLabelText('Predicate') as HTMLInputElement).value).toBe('preferred label');
		expect(value.getAttribute('aria-readonly')).toBe('false');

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

		const card = document.querySelector<HTMLElement>('.resource-card.is-nested')!;

		await expandNestedCard(card);

		const header = within(card).getByRole('group', { name: 'Type' });

		await userEvent.click(within(header).getByLabelText('Values'));
		await expect.poll(() => document.activeElement).toBe(within(header).getByLabelText('Values'));
		await userEvent.keyboard('plan');

		await expect.poll(() => optionLabelsOf(header)).toEqual(['Plant', 'Planter']);
	});

	it('starts a new blank node with [ where a value is to start, puts the focus into the input of its type, and writes it with the type', async () => {
		const { host } = await renderList();
		const row = rows()[1];

		await userEvent.click(valuesOf(row));
		await userEvent.keyboard('{End}, [[');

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
		// The comma that started the value is dropped as the text is applied.
		expect(valueTextOf(row)).toBe('Thing');
	});

	it('starts a new blank node with [ right after a name too, but types it inside an IRI', async () => {
		await renderList();

		const row = rows()[1];

		await userEvent.click(valuesOf(row));
		await userEvent.keyboard('{End}, <http://example.org/a[[');

		expect(valueTextOf(row)).toBe('Thing, <http://example.org/a[');
		expect(within(row).queryByRole('group', { name: 'New blank node' })).toBeNull();

		await userEvent.keyboard('{Backspace}>[[');

		await expect.poll(() => within(row).queryByRole('group', { name: 'New blank node' })).not.toBeNull();
	});

	it('opens the menu of a nested card, which has no button, by its key and by a right-click on its title bar, and removes the node from it', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });
		const { host } = await renderList(cardBody, [nodeCardBody]);
		const card = document.querySelector<HTMLElement>('.resource-card.is-nested')!;
		const titleBar = card.querySelector<HTMLElement>('.nested-card-title-bar')!;
		const menu = () => document.querySelector<HTMLElement>('.form-menu');

		expect(within(card).queryByRole('button', { name: 'More actions' })).toBeNull();

		await act(async () => within(titleBar).getByRole('button', { name: 'Expand' }).focus());
		await act(async () => {
			runFormEditorCommand('openMenu', document.activeElement);
		});
		await expect.poll(() => document.activeElement?.textContent).toMatch(/^Expand/);

		await userEvent.keyboard('{Escape}');

		expect(menu()).toBeNull();

		await userEvent.click(titleBar, { button: 'right' });
		await expect.poll(() => menu()).not.toBeNull();
		await userEvent.click(within(menu()!).getByRole('menuitem', { name: 'Remove' }));

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.comment, values: [] }]);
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

	it('shows neither the type nor a request for one in a collapsed nested card, only its title bar: the icon of its type, the id of its node and its expander', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

		await renderList(cardBody, [nodeCardBody]);

		const box = document.querySelector<HTMLElement>('.resource-card.is-nested')!;
		const titleBar = box.querySelector<HTMLElement>(':scope > .nested-card-title-bar')!;
		const leftIn = (element: Element): number => Math.round(element.getBoundingClientRect().left - box.getBoundingClientRect().left);

		expect(within(box).queryByRole('button', { name: 'Choose type' })).toBeNull();
		expect(box.querySelector('.statement-line')).toBeNull();
		expect(Array.from(titleBar.children).map(child => child.classList[0])).toEqual(['type-icon', 'nested-card-name', 'icon-button']);
		expect(titleBar.querySelector('.nested-card-name')!.textContent).toBe('_:b1');
		// The icon in from the edge of the box, the id past the icon, and the expander in from its end.
		expect(leftIn(titleBar.querySelector('.type-icon')!)).toBe(NESTED_ICON_EDGE);
		expect(leftIn(titleBar.querySelector('.nested-card-name')!)).toBe(NESTED_ICON_EDGE + GUTTER_GAP);
		expect(Math.round(box.getBoundingClientRect().right - titleBar.querySelector('.card-expander')!.getBoundingClientRect().right)).toBe(NESTED_EDGE);
	});

	it('gives every row of one line the height of the row token of a wide card, whether it holds a field or pills', async () => {
		await renderList();

		const rowHeight = parseFloat(getComputedStyle(rows()[0]).getPropertyValue('--line-box')) + 2 * parseFloat(getComputedStyle(rows()[0].querySelector('.statement-cells')!).paddingTop);

		expect(rowHeight).toBe(27.5);
		expect(rows().map(row => row.getBoundingClientRect().height)).toEqual([rowHeight, rowHeight]);
	});

	it('stacks the predicate of a row of a narrow card above its values, both at the content edge, the text of its IRI in the footer on the content edge too', async () => {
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

		// The values of a row end before the column of the remove button, in the card and in the box.
		expect(rightOf(card) - card.clientLeft - rightOf(labelRow.querySelector('.statement-values')!)).toBe(CONTENT_END + VALUES_END_ROOM);
		expect(rightOf(box) - rightOf(within(box).getByRole('group', { name: 'rdfs:label' }).querySelector('.statement-values')!)).toBe(NESTED_EDGE + VALUES_END_ROOM);
		// A narrow card gives the box the whole row from the content edge, a wide one the value column, the box starting a little before either.
		expect(leftOf(box) - leftOf(card) - card.clientLeft).toBe((width < 560 ? CONTENT_EDGE : VALUE_EDGE) - NESTED_EDGE);
	});

	it('puts the text of the predicates of a wide card and of the IRI in its footer at the content edge, and every kind of value at the edge of the value column', async () => {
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
		expect(xOf(valuesOf(rows()[1]).querySelector('.manchester-entity'))).toBe(VALUE_EDGE);
		expect(textOf(within(rows()[0]).getByLabelText('Value 1'))).toBe(VALUE_EDGE);
		expect(textOf(lastAddProperty().querySelector('vscode-textfield'))).toBe(CONTENT_EDGE);
	});

it('draws a resource as its name in resource blue, wrapping within the value column, with no fill, even under the pointer', async () => {
		const long = Array.from({ length: 12 }, () => 'A resource with a label far too long to be shown whole').join(' ');

		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', long)])])));

		const editor = valuesOf(rows()[0]);
		const name = editor.querySelector<HTMLElement>('.manchester-entity')!;

		expect(name.getBoundingClientRect().right).toBeLessThanOrEqual(editor.closest('.statement-values')!.getBoundingClientRect().right);
		expect(getComputedStyle(name).color).toBe('rgb(55, 148, 255)');
		expect(getComputedStyle(name).backgroundColor).toBe('rgba(0, 0, 0, 0)');

		await userEvent.hover(name);

		expect(getComputedStyle(editor).backgroundColor).toBe('rgba(0, 0, 0, 0)');
		expect(getComputedStyle(editor).outlineStyle).toBe('none');
	});

	it('moves a nested card dragged by its title bar under the last one to the end, with no grip before it', async () => {
		const nodes = [RdfDataFactory.blankNode('n1'), RdfDataFactory.blankNode('n2')];
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', nodes.map(node => ({ term: node, editable: true, nested: { term: node, propertyCount: 1 } })))]));
		const { host } = await renderList(cardBody, nodes.map(node => withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView(node.value)])] })));
		const [first, second] = Array.from(document.querySelectorAll<HTMLElement>('.statement-value-movable'));
		const handle = first.querySelector<HTMLElement>('.resource-card.is-nested > .nested-card-title-bar.is-draggable')!;
		const anchors = cardBody.predicates[0].values.map(value => value.anchor);

		expect(first.querySelector('.row-grip')).toBeNull();
		expect(getComputedStyle(handle).cursor).toBe('grab');

		const row = first.closest<HTMLElement>('.statement-line')!;
		const rowBox = row.getBoundingClientRect();
		const below = second.getBoundingClientRect().bottom + 2 - rowBox.top;

		// Dropped in the room under the last card, not on a card.
		await userEvent.dragAndDrop(handle, row, { targetPosition: { x: rowBox.width / 2, y: Math.min(below, rowBox.height - 1) } });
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

	it('moves a row dragged by its grip onto the lower half of another to after it', async () => {
		const { host } = await renderList();
		const grip = await gripOf(rows()[0]);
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

		const grip = await gripOf(rowOf('ex:maxCount'));
		const target = rowOf('ex:minCount').getBoundingClientRect();

		await userEvent.dragAndDrop(grip, rowOf('ex:minCount'), { targetPosition: { x: target.width / 2, y: target.height * 0.75 } });
		await expect.poll(() => host.submitted.length).toBe(1);

		// Into the gap after the row it is dropped on: before the row that follows that one.
		expect(host.submitted[0].operations).toEqual([{ op: 'moveProperty', subject: node, predicate: `${EXAMPLE_NAMESPACE}maxCount`, target: `${EXAMPLE_NAMESPACE}class`, placement: 'before' }]);
	});

	it('opens the menu of a row under its predicate field by its command, and gives the focus back to the field on Escape', async () => {
		await renderList();

		const field = await focusPredicate(rows()[0]);

		await runCommand('openMenu', field);
		await expect.poll(() => document.querySelector<HTMLElement>('.form-menu')).not.toBeNull();

		const menu = document.querySelector<HTMLElement>('.form-menu')!.getBoundingClientRect();

		expect(Math.abs(menu.left - field.getBoundingClientRect().left)).toBeLessThanOrEqual(1);
		expect(Math.abs(menu.top - field.getBoundingClientRect().bottom)).toBeLessThanOrEqual(1);

		await userEvent.keyboard('{Escape}');

		await expect.poll(() => field.contains(document.activeElement) || document.activeElement === field).toBe(true);
	});

	it.each([
		['down', 0, 'moveDown', 1],
		['up', 1, 'moveUp', 0]
	] as const)('keeps the focus in the predicate of a row moved %s by its command, once the row stands in its new place', async (_direction, from, command, to) => {
		const { host, deliver } = await renderList();

		await runCommand(command, await focusPredicate(rows()[from]));
		await expect.poll(() => host.submitted.length).toBe(1);
		await act(async () => host.settle({ ok: true, version: 2 }));
		await deliver({ ...SAMPLE, predicates: [SAMPLE.predicates[0], SAMPLE.predicates[2], SAMPLE.predicates[1]] });

		expect(rows().map(row => row.getAttribute('aria-label'))).toEqual(['rdfs:subClassOf', 'rdfs:label']);
		await expect.poll(() => within(rows()[to]).getByLabelText('Predicate').matches(':focus-within')).toBe(true);
	});

it('puts the comment of a resource above the text of the values of its row, which moves down as the comment grows', async () => {
		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), { ...createIriView('ex:B', 'B'), comments: ['about B'] }])])));

		const boxOf = (element: Element | null) => element!.getBoundingClientRect();
		const editor = valuesOf(rows()[0]);
		const rendered = document.querySelector<HTMLElement>('.statement-value-comment .comment-body')!;

		expect(editor.textContent).toBe('A, B');
		expect(boxOf(editor).top).toBeGreaterThanOrEqual(boxOf(rendered).bottom);

		await userEvent.click(rendered);
		await expect.poll(() => document.activeElement?.classList.contains('ProseMirror')).toBe(true);

		const field = document.activeElement!;
		const height = boxOf(field).height;

		await userEvent.keyboard('{End}{Enter}and more{Enter}and more');

		expect(boxOf(field).height).toBeGreaterThan(height);
		expect(boxOf(editor).top).toBeGreaterThanOrEqual(boxOf(field).bottom);
	});

	it('puts the comment of a property above its row, with no mark in the gutter, its text at the content edge and no line under it', async () => {
		const label = { ...createProperty('rdfs:label', [createLiteralView('Tree')]), comments: ['the name'] };

		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));

		const boxOf = (element: Element | null) => element!.getBoundingClientRect();
		const row = document.querySelector('.statement-line[aria-label="rdfs:label"]')!;
		const comment = row.querySelector('.statement-property-comment')!;
		const cells = boxOf(row.querySelector('.statement-cells'));
		const body = boxOf(comment.querySelector('.comment-body'));

		expect(boxOf(comment).bottom).toBeLessThanOrEqual(cells.top);
		expect(comment.textContent).toBe('the name');
		expect(Math.round(body.left)).toBe(Math.round(cells.left));
		expect(Math.round(body.right)).toBe(Math.round(cells.right));
		expect(getComputedStyle(comment).borderBottomStyle).toBe('none');
	});

	it('keeps the cells of a row with a comment above it where the cells of the other rows stand, however long its text', async () => {
		const long = 'An agreement having a balance, as in a bank account, or credit card account, or Accounts Receivable account, and some more words to wrap it.';
		const label = { ...createProperty('rdfs:label', [createLiteralView(long)]), comments: ['the name'] };

		await renderList(withAnchors(createTestCardBody([createProperty('rdfs:comment', [createLiteralView('x')]), label])));

		const boxOf = (element: Element | null) => element!.getBoundingClientRect();
		const [plain, commented] = ['rdfs:comment', 'rdfs:label'].map(name => document.querySelector(`.statement-line[aria-label="${name}"]`)!);
		const cellsOf = (row: Element) => boxOf(row.querySelector(':scope > .statement-cells'));

		expect(cellsOf(commented).left).toBe(cellsOf(plain).left);
		expect(cellsOf(commented).right).toBe(cellsOf(plain).right);
		expect(boxOf(commented.querySelector('.statement-predicate')).left).toBe(boxOf(plain.querySelector('.statement-predicate')).left);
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

	it('takes the highlighted predicate with Tab, as with Enter, and goes on to the values', async () => {
		const comment = createTermOption(RDFS.comment, 'comment', { prefixedName: 'rdfs:comment' });
		const schemaComment = createTermOption('https://schema.org/comment', 'comment', { source: 'workspace' });
		const termSearch = createTermSearchStub({ predicate: [comment, schemaComment] });

		await renderList(SAMPLE, [], RESOURCES, 1000, termSearch);
		await runCommand('insertBelow', within(lastAddProperty()).getByLabelText('Add property'));
		await userEvent.keyboard('comme');
		await expect.poll(() => optionLabelsOf(rows()[rows().length - 1])).toEqual(['comment', 'comment']);
		await userEvent.keyboard('{ArrowDown}{Tab}');

		const row = rows()[rows().length - 1];

		await expect.poll(() => document.activeElement?.closest('.statement-line')).toBe(row);
		expect(row.getAttribute('data-predicate')).toBe('https://schema.org/comment');
		expect(row.querySelector('.row-error')).toBeNull();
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

	it('stops Tab at the values, the remove button of a row after them, and the Add property row only', async () => {
		await renderList();

		const stops: Element[] = [];

		for (let step = 0; step < 12 && !stops.some(stop => stop.matches('.add-property-row .input-field')); step++) {
			await userEvent.keyboard('{Tab}');

			if (document.activeElement && document.activeElement !== document.body) {
				stops.push(document.activeElement);
			}
		}

		expect(stops.length).toBeGreaterThan(1);
		expect(stops.filter(stop => !stop.matches('.literal-field-input, .is-adder .input-field, .comment-body, .row-remove, .add-property-row .input-field'))).toEqual([]);
		expect(stops.some(stop => stop.matches('.row-remove'))).toBe(true);
		expect(stops[stops.length - 1].matches('.add-property-row .input-field')).toBe(true);
	});

	it('dims a row while it is dragged by its grip', async () => {
		await renderList();

		const label = await gripOf(rows()[1]);

		await act(async () => {
			fireEvent.dragStart(label, { dataTransfer: new DataTransfer() });
		});

		expect(rows()[1].classList.contains('is-dragged')).toBe(true);
		expect(parseFloat(getComputedStyle(rows()[1]).opacity)).toBeLessThan(1);

		await act(async () => {
			fireEvent.dragEnd(label, { dataTransfer: new DataTransfer() });
		});

		expect(rows()[1].classList.contains('is-dragged')).toBe(false);
	});

	it('moves a row dropped over the first row of the card to the top, and one dropped under the last row to the bottom', async () => {
		const { host, unmount } = await renderList();
		const first = rows()[0];

		await userEvent.dragAndDrop(await gripOf(rows()[1]), first, { targetPosition: { x: first.getBoundingClientRect().width / 2, y: 3 } });
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{ op: 'moveProperty', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, target: RDFS.label, placement: 'before' }]);

		unmount();

		const bottom = await renderList();

		const list = document.querySelector<HTMLElement>('.statement-list')!;

		await userEvent.dragAndDrop(await gripOf(rows()[0]), list, { targetPosition: { x: list.getBoundingClientRect().width / 2, y: list.getBoundingClientRect().height - 2 } });
		await expect.poll(() => bottom.host.submitted.length).toBe(1);

		expect(bottom.host.submitted[0].operations).toEqual([{ op: 'moveProperty', subject: TEST_SUBJECT, predicate: RDFS.label, target: RDFS.subClassOf, placement: 'after' }]);
	});

it('shows the blank nodes of a row as their nested cards, which Ctrl+↓ and Ctrl+↑ go through, into the fields of an expanded card', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')]), createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

		await renderList(cardBody, [nodeCardBody]);

		const row = rows()[1];

		await userEvent.click(within(row).getByRole('button', { name: 'Expand' }));
		await expect.poll(() => within(row).queryByDisplayValue('Leaf')).not.toBeNull();

		expect(within(row).queryByRole('button', { name: 'Add value' })).toBeNull();

		const field = within(rows()[0]).getByLabelText('Value 1');
		const nestedCard = row.querySelector<HTMLElement>('.resource-card.is-nested')!;

		// Ctrl+↓ goes into the card: its type, its label and its Add property row.
		await userEvent.click(field);
		await runCommand('focusNextRow');

		expect(nestedCard.querySelector('.statement-line.is-types-row')!.contains(document.activeElement)).toBe(true);

		await runCommand('focusNextRow');

		expect(document.activeElement).toBe(within(nestedCard).getByDisplayValue('Leaf'));

		await runCommand('focusNextRow');

		expect(nestedCard.querySelector('.add-property-row')!.contains(document.activeElement)).toBe(true);

		// Ctrl+↑ goes back up through the card to the row above it.
		await runCommand('focusPreviousRow');
		await runCommand('focusPreviousRow');
		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(field);
	});

it('shows no text cursor on a nested card nor on a predicate that is no field', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

		await renderList(cardBody, [nodeCardBody]);

		const row = rows()[0];
		const card = row.querySelector<HTMLElement>('.resource-card.is-nested')!;

		expect(getComputedStyle(card).cursor).not.toBe('text');
		// A predicate that is no field, as the type of a card, shows no text cursor; the input of a predicate field keeps its own.
		expect(getComputedStyle(document.querySelector('.statement-line.is-types-row .statement-predicate')!).cursor).toBe('default');
		expect(getComputedStyle(row.querySelector('.statement-predicate vscode-textfield')!.shadowRoot!.querySelector('input')!).cursor).toBe('text');
	});

it('starts the text of the type of a nested card where the text of the resources of its rows starts', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 2 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdf:type', [createIriView('owl:Class', 'Class')]), createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A')])] });

		await renderList(cardBody, [nodeCardBody]);
		await userEvent.click(within(rows()[0]).getByRole('button', { name: 'Expand' }));

		await expect.poll(() => document.querySelector('.resource-card.is-nested .statement-line[aria-label="rdfs:seeAlso"]')).not.toBeNull();

		const card = document.querySelector<HTMLElement>('.resource-card.is-nested')!;
		const textStart = (row: HTMLElement): number => Math.round(valuesOf(row).querySelector('.manchester-entity')!.getBoundingClientRect().left);

		expect(textStart(card.querySelector<HTMLElement>('.statement-line.is-types-row')!)).toBe(textStart(card.querySelector<HTMLElement>('.statement-line[aria-label="rdfs:seeAlso"]')!));
	});

	it('moves the predicate of a row that starts with a collapsed nested card down onto the line of the title bar of the card', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 1 } }])]));
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

		await renderList(cardBody, [nodeCardBody]);

		const row = rows()[0];
		const centreOf = (element: Element): number => element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2;
		const box = row.querySelector('.resource-card.is-nested')!;
		// The line of the text of the predicate field.
		const centre = centreOf(row.querySelector('.statement-predicate vscode-textfield')!.shadowRoot!.querySelector('.root')!);

		expect(Math.abs(centreOf(box.querySelector('.nested-card-title-bar')!) - centre)).toBeLessThanOrEqual(1);
		expect(Math.abs(centreOf(box.querySelector('.nested-card-chevron')!) - centre)).toBeLessThanOrEqual(1);
	});

it('keeps text typed after the resources of a row in their text, which starts no literal', async () => {
		await renderList(MIXED);

		const row = rows()[0];
		const editor = valuesOf(row);

		await userEvent.click(editor);
		await userEvent.keyboard('{End}, Tall oak');

		expect(valueTextOf(row)).toBe('A, Tall oak');
		expect(document.activeElement).toBe(editor);
		expect(within(row).queryByLabelText('Value 2')).toBeNull();
	});

it('starts a literal at the first character typed into the text of the values of a row of literals, keeping the caret', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:note', [createLiteralView('First')])]));
		const { host } = await renderList(cardBody);
		const row = rows()[0];

		// A row of literals shows the text of its resources once Ctrl+Enter in a literal gives it the focus.
		await userEvent.click(within(row).getByLabelText('Value 1'));
		await runCommand('insertBelow');
		await expect.poll(() => document.activeElement).toBe(valuesOf(row));
		await userEvent.keyboard('Tall oak');

		const literal = within(row).getByLabelText('Value 2') as HTMLTextAreaElement;

		expect(literal.value).toBe('Tall oak');
		expect(document.activeElement).toBe(literal);
		expect(valueTextOf(row)).toBe('');

		await leaveList();

		expect(host.submitted[0].operations[0]).toMatchObject({ op: 'setValues', values: [{ kind: 'existing' }, { kind: 'term', term: RdfDataFactory.literal('Tall oak') }] });
	});

it('starts a literal of the datatype the range of the predicate names, and suggests no other datatype', async () => {
		const cardBody = withAnchors(createTestCardBody([
			{ ...createProperty('ex:planted', [{ term: RdfDataFactory.literal('2020-01-01', RdfDataFactory.namedNode(XSD.date)), editable: true }]), range: { type: 'literal', datatype: XSD.date, source: 'range' } },
			{ ...createProperty('ex:note', [createLiteralView('First')]), range: { type: 'literal', datatype: XSD.string, source: 'range' } }
		]));

		await renderList(cardBody);

		for (const [index, typed, datatype] of [[0, '2024-02-29', 'date'], [1, '42', 'string']] as const) {
			const row = rows()[index];

			await userEvent.click(within(row).getByLabelText('Value 1'));
			await runCommand('insertBelow');
			await expect.poll(() => document.activeElement).toBe(valuesOf(row));
			await userEvent.keyboard(typed);

			expect((within(row).getByLabelText('Value 2') as HTMLTextAreaElement).value).toBe(typed);
			expect(within(row).queryByRole('button', { name: /^Suggested datatype/ })).toBeNull();
			expect(within(row).getByRole('button', { name: `Datatype ${datatype}, change` })).toBeTruthy();
		}
	});

it('starts a text value with " where a value is to start, which suggests the datatype its text looks like', async () => {
		await renderList(MIXED);

		const row = rows()[0];

		await userEvent.click(valuesOf(row));
		await userEvent.keyboard('{End}, "');

		const literal = within(row).getByLabelText('Value 3') as HTMLTextAreaElement;

		expect(document.activeElement).toBe(literal);
		expect(literal.value).toBe('');

		await userEvent.keyboard('2024-02-29');

		expect(within(row).getByRole('button', { name: 'Suggested datatype date, accept' }).textContent).toBe('date?');

		await userEvent.keyboard('{Tab}');

		expect(within(row).getByRole('button', { name: 'Datatype date, change' })).toBeTruthy();
		expect(document.activeElement).toBe(literal);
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
		expect(valueTextOf(row)).toBe('ex:Tree');
		expect(document.activeElement).toBe(valuesOf(row));

		await leaveList();

		expect(host.submitted[0].operations[0]).toMatchObject({ values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Tree`) }] });
	});

	it('guards no annotation shown at rest, and leaves the keyboard unguarded', async () => {
		await renderList(MIXED);

		const row = rows()[0];

		await userEvent.click(within(row).getByLabelText('Value 1'));

		expect(within(row).getByRole('button', { name: 'Datatype string, change' }).classList.contains('is-guarded')).toBe(true);

		await userEvent.click(valuesOf(rows()[0]));
		await userEvent.keyboard('{End}, "42');

		// Tab accepts the suggestion that just appeared at once.
		expect(within(row).getByRole('button', { name: 'Suggested datatype integer, accept' }).classList.contains('is-guarded')).toBe(true);

		await userEvent.keyboard('{Tab}');

		expect(within(row).getByRole('button', { name: 'Datatype integer, change' }).classList.contains('is-guarded')).toBe(false);
	});

});

describe('StatementList, asking for a value in a browser', () => {
it('shows no placeholder in the text of a row of inferred values only, which a click on it reaches', async () => {
		const inferred = { ...createIriView('ex:Agreement', 'Agreement'), editable: false, inferred: true };
		const property = createProperty('rdfs:subClassOf', [inferred]);

		await renderList(createTestCardBody([{ ...property, predicate: { ...property.predicate, editable: false } }]));

		const editor = valuesOf(rows()[0]);

		expect(editor.getAttribute('data-placeholder')).toBeNull();

		await userEvent.click(editor);

		expect(document.activeElement).toBe(editor);
	});

	it('shows no line under the card of a node in a list while the focus is in that card', async () => {
		const node = RdfDataFactory.blankNode('restriction');
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')]), createProperty('ex:onProperty', [createIriView('ex:p', 'p')])] });
		const list = createListView(500, [createIriView('ex:Agreement', 'Agreement'), { term: node, editable: true, nested: { term: node, propertyCount: 2 } }]);

		await renderList(createTestCardBody([createProperty('ex:intersectionOf', [list])]), [nodeCardBody]);

		const box = document.querySelector<HTMLElement>('.list-value-field .resource-values')!;
		const card = box.querySelector<HTMLElement>('.resource-values-block')!;

		await expandNestedCard(card.querySelector<HTMLElement>('.resource-card.is-nested')!);
		await userEvent.click(valuesOf(card.querySelector<HTMLElement>('.statement-line.is-types-row')!));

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

		await expandNestedCard(card);

		const accentOf = (element: Element): string => getComputedStyle(element).outlineStyle;
		const typeBox = valuesOf(card.querySelector<HTMLElement>('.statement-line.is-types-row')!);

		await userEvent.click(typeBox);

		const others = Array.from(card.querySelectorAll(':is(.input-field:not(.is-new), .resource-values)')).filter(field => field !== typeBox && !typeBox.contains(field));

		// The text of the values frames the line of its caret.
		expect(typeBox.querySelector('.value-text-line.is-current')).not.toBeNull();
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

		for (const opened of [1, 2]) {
			await expect.poll(() => within(document.body).queryAllByRole('button', { name: 'Expand' }).length).toBeGreaterThan(0);
			await userEvent.click(within(document.body).getAllByRole('button', { name: 'Expand' })[0]);
			await expect.poll(() => document.querySelectorAll('.resource-card.is-nested > .statement-list > .is-types-row').length).toBe(opened);
		}

		await expect.poll(() => document.querySelectorAll('.resource-card.is-nested .add-property-row').length).toBe(2);
	}

	/**
	 * Where the focus stands, told so the walk can be compared: the row and the caret of a box, the
	 * text of the values of a row, the text of a literal, the predicate of a row, the card of an Add property row or a comment.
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

		if (active.classList.contains('value-text-editor')) {
			return `${rowLabel} values`;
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
		'Type values',
		'rdfs:subClassOf values',
		'ex:intersectionOf @1',
		'Type values',
		'ex:onProperty values',
		'ex:someValuesFrom values',
		'add _:restriction',
		'ex:intersectionOf @2',
		'add _:class',
		'add card'
	];

	it('goes down through the values into the nested cards, stopping at the text of the values of a row and in the gaps of a list before a card and after it, and back up the same way', async () => {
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

		expect(focusedStop()).toBe('ex:someValuesFrom values');
		// The row of the outer card has no text of values after the card, so the focus goes on to the end of the card.
		expect(await walk('focusAfterNestedCard', 2)).toEqual(['ex:intersectionOf @2', 'add card']);

		await walk('focusPreviousRow', 4);

		expect(focusedStop()).toBe('ex:someValuesFrom values');
		expect(await walk('focusBeforeNestedCard', 2)).toEqual(['ex:intersectionOf @1', 'rdfs:label Tree']);
		expect(await walk('focusBeforeNestedCard', 1)).toEqual(['rdfs:label Tree']);
	});

	it('gives each Add property row a field of one line box, the row ending a nested card at the room of its box and a card after some room', async () => {
		await renderNestedCards();

		const restrictionCard = document.querySelector<HTMLElement>('.resource-card.is-nested[data-resource-id="_:restriction"]')!;
		const nestedField = restrictionCard.querySelector<HTMLElement>(':scope > .statement-list > .add-property-row vscode-textfield')!;
		const cardField = document.querySelector<HTMLElement>('.resource-card-body > .statement-list > .add-property-row vscode-textfield')!;
		const card = cardField.closest<HTMLElement>('.resource-card-body')!.closest<HTMLElement>('.resource-card')!;

		expect(nestedField.getBoundingClientRect().height).toBeCloseTo(parseFloat(getComputedStyle(nestedField).getPropertyValue('--line-box')), 0);

		// The rows are as high; the nested card ends at the room its box keeps under its rows, a card keeps some room after it, before its footer.
		const nestedRow = nestedField.closest<HTMLElement>('.add-property-row')!.getBoundingClientRect();
		const cardRow = cardField.closest<HTMLElement>('.add-property-row')!.getBoundingClientRect();

		expect(cardRow.height).toBe(nestedRow.height);
		expect(Math.round(restrictionCard.getBoundingClientRect().bottom - nestedRow.bottom)).toBe(NESTED_EDGE);
		expect(Math.round(card.querySelector<HTMLElement>(':scope > .resource-card-footer')!.getBoundingClientRect().top - cardRow.bottom)).toBe(4);

		// With the focus, the underline of the field of the card shows over the border of the card.
		const field = cardField.getBoundingClientRect();

		cardField.focus();

		expect(document.elementFromPoint(field.left + field.width / 2, field.bottom - 0.5)).toBe(cardField);
	});

	it('draws no line over an Add property row after a comment that ends the card', async () => {
		await renderList({ ...withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')])])), endComments: ['the end'] });

		expect(getComputedStyle(document.querySelector('.resource-card-body > .statement-list > .add-property-row')!, '::before').borderTopStyle).not.toBe('dotted');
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
		expect(await walk('focusNextCell', 1)).toEqual(['Type values']);
		expect(await walk('focusPreviousCell', 1)).toEqual(['predicate type']);
		expect(await walk('focusNextRow', 1)).toEqual(['predicate rdfs:subClassOf']);
		expect(await walk('focusNextCell', 1)).toEqual(['rdfs:subClassOf values']);
		expect(await walk('focusNextRow', 1)).toEqual(['ex:intersectionOf @1']);
	});

	it('folds the innermost card around the focus by Ctrl+Shift+[, and from a card that is collapsed already the card around it, one level a press', async () => {
		await renderNestedCards();
		await userEvent.click(within(rows()[0]).getByLabelText('Value 1'));
		await walk('focusNextRow', 6);

		const cardOfFocus = (): string | undefined => document.activeElement?.closest<HTMLElement>('.resource-card.is-nested')?.dataset.resourceId;

		expect(focusedStop()).toBe('ex:someValuesFrom values');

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
		expect(await walk('focusNextCell', 4)).toEqual(['chevron expanded', 'predicate type', 'Type values', 'Type values']);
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

/**
 * The placeholder rows of a new concept: a definition and its required preferred label, in English.
 */
const DEFINITION_ROW: PlaceholderRowData = { predicate: SKOS.definition, label: 'definition', required: false, hint: 'Text', valueType: 'literal', language: 'en' };
const PREF_LABEL_ROW: PlaceholderRowData = { predicate: SKOS.prefLabel, label: 'preferred label', required: true, hint: 'Text', valueType: 'literal', language: 'en' };

/**
 * A concept with nothing but its type, as the card of a new one shows it once its type is written.
 */
const CONCEPT = withAnchors(createTestCardBody([createProperty('rdf:type', [createIriView('skos:Concept', 'Concept')])]));

/**
 * The placeholder rows in an element.
 * @param element The element; the page by default.
 * @returns The rows, in order.
 */
function placeholderRowsIn(element: ParentNode = document): HTMLElement[] {
	return Array.from(element.querySelectorAll<HTMLElement>('.statement-line.is-placeholder'));
}

/**
 * The label of the predicate of a row.
 * @param row The row.
 * @returns The label.
 */
function predicateLabelOf(row: HTMLElement): string | null | undefined {
	return row.querySelector('.statement-predicate-text')?.textContent;
}

/**
 * Render the card of a new concept, which the form created, offering its placeholder rows.
 * @returns What {@link renderList} returns.
 */
async function renderCreatedConcept(): Promise<Awaited<ReturnType<typeof renderList>>> {
	const termSearch = createTermSearchStub({}, [], {}, { [TEST_SUBJECT.value]: [DEFINITION_ROW, PREF_LABEL_ROW] });
	const rendered = await renderList(CONCEPT, [], RESOURCES, 1000, termSearch, [RdfDataFactory.namedNode(RDFS.label), RdfDataFactory.namedNode(SKOS.prefLabel)]);

	rendered.editing.createdResources.add(TEST_SUBJECT);
	await rendered.deliver(CONCEPT);
	await expect.poll(() => placeholderRowsIn().length).toBe(2);

	return rendered;
}

describe('StatementList, placeholder rows of a resource the form created in a browser', () => {
	it('offers none for a resource the form did not create', async () => {
		const termSearch = createTermSearchStub({}, [], {}, { [TEST_SUBJECT.value]: [PREF_LABEL_ROW] });

		await renderList(CONCEPT, [], RESOURCES, 1000, termSearch);
		await new Promise(resolve => setTimeout(resolve, 50));

		expect(placeholderRowsIn()).toEqual([]);
		expect(termSearch.placeholderSubjects).toEqual([]);
	});

	it('offers the common properties of a new concept in their order after its type and before Add property, the required one marked, each with the hint and the language of its value', async () => {
		await renderCreatedConcept();

		const [definition, prefLabel] = placeholderRowsIn();

		expect(placeholderRowsIn().map(predicateLabelOf)).toEqual(['definition', 'preferred label']);
		expect(prefLabel.querySelector('.statement-predicate-mark.is-required')?.textContent).toBe('required');
		expect(definition.querySelector('.statement-predicate-mark')).toBeNull();
		expect(valuesOf(definition).dataset.placeholder).toBe('Text');
		expect(valuesOf(definition).dataset.annotation).toBe('en');
		expect(getComputedStyle(valuesOf(definition), '::after').content).toBe('"en"');
		expect(prefLabel.compareDocumentPosition(lastAddProperty()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('puts the focus into the value of the label once the rows are offered, with the language at the end of the line', async () => {
		await renderCreatedConcept();

		const prefLabel = placeholderRowsIn()[1];

		await expect.poll(() => document.activeElement).toBe(valuesOf(prefLabel));
		expect(within(prefLabel).getByRole('button', { name: 'Language en, change' })).toBeTruthy();
	});

	it('writes nothing for a placeholder row left empty, and one statement for the value typed into one', async () => {
		const { host } = await renderCreatedConcept();
		const [definition, prefLabel] = placeholderRowsIn();

		await userEvent.click(valuesOf(definition));
		await leaveList();

		expect(host.submitted).toEqual([]);
		expect(placeholderRowsIn()).toHaveLength(2);

		await userEvent.click(valuesOf(prefLabel));
		await userEvent.keyboard('Tree');
		await leaveList();

		await expect.poll(() => host.submitted.length).toBe(1);
		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: SKOS.prefLabel, values: [{ kind: 'term', term: RdfDataFactory.literal('Tree', 'en') }] }]);
	});

	it('keeps a placeholder row in its place once its value is written, before the rows offered after it', async () => {
		const { host, deliver } = await renderCreatedConcept();
		const prefLabel = placeholderRowsIn()[1];

		await userEvent.click(valuesOf(prefLabel));
		await userEvent.keyboard('Tree');
		await leaveList();
		await expect.poll(() => host.submitted.length).toBe(1);
		await act(async () => host.settle({ ok: true, version: 2 }));
		await deliver(withAnchors(createTestCardBody([createProperty('rdf:type', [createIriView('skos:Concept', 'Concept')]), createProperty('skos:prefLabel', [createLiteralView('Tree', 'en')])])));

		expect(placeholderRowsIn().map(predicateLabelOf)).toEqual(['definition']);
		expect(rows()).toEqual([placeholderRowsIn()[0], prefLabel]);
		expect(prefLabel.classList.contains('is-placeholder')).toBe(false);
	});

	it('dismisses a placeholder row with Escape while nothing is typed into it, and with its remove button, for the card', async () => {
		const { editing, deliver } = await renderCreatedConcept();
		const [definition, prefLabel] = placeholderRowsIn();

		await userEvent.click(valuesOf(definition));
		await userEvent.keyboard('{Escape}');

		await expect.poll(() => placeholderRowsIn().map(predicateLabelOf)).toEqual(['preferred label']);
		expect(prefLabel.isConnected).toBe(true);

		fireEvent.click(within(prefLabel).getByRole('button', { name: 'Dismiss property' }));

		await expect.poll(() => placeholderRowsIn()).toEqual([]);
		expect(editing.createdResources.isDismissed(TEST_SUBJECT, SKOS.definition)).toBe(true);

		await deliver(CONCEPT);

		expect(placeholderRowsIn()).toEqual([]);
	});

	it('opens the card of a blank node started with a type on its placeholder rows, until the card is collapsed', async () => {
		const node = RdfDataFactory.blankNode('b9');
		const nodeCardBody = withAnchors({ subject: node, predicates: [createProperty('rdf:type', [createIriView('owl:Restriction', 'Restriction')])] });
		const onProperty: PlaceholderRowData = { predicate: `${TEST_NAMESPACES.owl}onProperty`, label: 'on property', required: true, hint: 'Property' };
		const someValuesFrom: PlaceholderRowData = { predicate: `${TEST_NAMESPACES.owl}someValuesFrom`, label: 'some values from', required: false, hint: 'Class' };
		const termSearch = createTermSearchStub({}, [], {}, { [node.value]: [onProperty, someValuesFrom] });
		const { host, deliver } = await renderList(SAMPLE, [nodeCardBody], RESOURCES, 1000, termSearch);
		const row = rows()[1];

		await userEvent.click(valuesOf(row));
		await userEvent.keyboard('{End}, [[');
		await expect.poll(() => document.activeElement?.getAttribute('aria-label')).toBe('New value');
		await userEvent.keyboard('owl:Restriction{Enter}');
		await leaveList();
		await expect.poll(() => host.submitted.length).toBe(1);
		await act(async () => host.settle({ ok: true, version: 2 }));
		await deliver({ ...SAMPLE, predicates: SAMPLE.predicates.map(property => property.predicate.term.value === RDFS.subClassOf ? { ...property, values: [...property.values, { term: node, editable: true, anchor: 600, nested: { term: node, propertyCount: 1 } }] } : property) });

		const card = document.querySelector<HTMLElement>('.resource-card.is-nested')!;

		await expect.poll(() => placeholderRowsIn(card).map(predicateLabelOf)).toEqual(['on property', 'some values from']);

		await userEvent.click(within(card).getByRole('button', { name: 'Collapse' }));
		await expandNestedCard(card);

		expect(placeholderRowsIn(card)).toEqual([]);
	});
});
