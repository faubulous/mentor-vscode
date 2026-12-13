// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, within } from '@testing-library/react';
import type { ManchesterSyntaxToken } from '@faubulous/mentor-rdf-parsers';
import { OWL, RDFS } from '@faubulous/mentor-rdf';
import { ClassExpressionTextRead } from '@src/services/editing/class-expression-text-reader';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { createTermSearchStub } from '@src/utilities/mocks/term-search-fixtures';
import { pressKeys, renderWebview } from '@src/utilities/mocks/webview-test-utils';
import { StatementValue } from '@src/services/editing/statement-value';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ManchesterTokenData, PredicateData, ResourceCardBodyData, TermData } from '../form-editor-model';
import { ClassExpressionRequest, IClassExpressionService } from '../services/class-expression-service.interface';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { getEditableText } from './manchester-editable';
import { StatementList } from './statement-list';

vi.mock('@src/views/webviews/views/form-editor/components/markdown-editor', () => import('@src/utilities/mocks/markdown-editor-stub'));

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * Make a token of a text.
 */
function token(start: number, end: number, kind: ManchesterSyntaxToken['kind'], iri?: string): ManchesterSyntaxToken {
	return { range: { start, end }, kind, ...(iri ? { iri } : {}) };
}

/**
 * `owl:Thing`, a named class, which stands as a pill.
 */
const THING: TermData = createIriView('owl:Thing', 'Thing');

/**
 * The tokens of a text in which every `Thing` names `owl:Thing`, `has topping` its property and
 * `some` is a keyword.
 * @param text The text.
 * @returns The tokens.
 */
function tokensOf(text: string): ManchesterTokenData[] {
	const names = Array.from(text.matchAll(/Thing|Cheese/g)).map(match => ({ ...token(match.index!, match.index! + match[0].length, 'entity', match[0] === 'Thing' ? OWL.Thing : `${EXAMPLE_NAMESPACE}Cheese`), label: match[0], iconName: 'mentor-rdf-class' }));
	const properties = Array.from(text.matchAll(/'has topping'/g)).map(match => ({ ...token(match.index!, match.index! + 13, 'entity', `${EXAMPLE_NAMESPACE}hasTopping`), label: 'has topping', iconName: 'mentor-rdf-property' }));
	const keywords = Array.from(text.matchAll(/\b(some|and|or)\b/g)).map(match => token(match.index!, match.index! + match[0].length, 'keyword'));

	return [...names, ...properties, ...keywords].sort((first, second) => first.range.start - second.range.start);
}

/**
 * A blank node written as a class expression.
 * @param id The identifier of the node.
 * @param text The expression, as the Manchester syntax writes it.
 * @returns The view of the node.
 */
function expressionView(id: string, text: string): TermData {
	return { term: RdfDataFactory.blankNode(id), editable: true, nested: { term: RdfDataFactory.blankNode(id), propertyCount: 3 }, manchester: { text, tokens: tokensOf(text) } };
}

/**
 * A restriction, as the Manchester syntax writes it.
 */
const RESTRICTION = expressionView('r', "'has topping' some Cheese");

/**
 * A subclass statement with the given values, whose predicate takes class expressions.
 */
function createCardBody(values: TermData[]): ResourceCardBodyData {
	const property: PredicateData = { predicate: createIriView('rdfs:subClassOf'), values, range: { type: 'resource', source: 'range', classExpression: 'class' } };

	return withAnchors(createTestCardBody([property]));
}

/**
 * Render the statements about a resource with a service that reads typed text as the given
 * answers tell.
 * @param cardBody The statements.
 * @param answer What a text reads as.
 * @param editable Whether the statements are edited.
 */
function renderList(cardBody: ResourceCardBodyData, answer: (request: ClassExpressionRequest) => ClassExpressionTextRead = request => ({ tokens: tokensOf(request.text), problems: [] }), editable = true) {
	const host = createEditingHostStub();
	const editing = editable ? new EditingController(host) : undefined;
	const requests: ClassExpressionRequest[] = [];
	const classExpressions: IClassExpressionService = {
		read: async request => {
			requests.push(request);

			return answer(request);
		}
	};
	const termSearch = createTermSearchStub({});
	const dataService = createResourceDataServiceStub([cardBody]);
	const context: FormEditorContextValue = { readOnly: !editable, editing, classExpressions, termSearch, namespaces: NAMESPACES, languageTags: {}, resources: [] };

	renderWebview(
		<FormEditorContext.Provider value={context}>
			<StatementList cardBody={cardBody} stale={false} dataService={dataService} depth={0} visited={[cardBody.subject]} />
		</FormEditorContext.Provider>
	);

	return { host, requests };
}

/**
 * The row of the subclass statement.
 */
function row(): HTMLElement {
	return document.querySelector<HTMLElement>(`.statement-line[data-predicate="${RDFS.subClassOf}"]`)!;
}

/**
 * The texts of the class expressions of the row.
 */
function inputs(): HTMLElement[] {
	return within(row()).queryAllByLabelText('Class expression');
}

/**
 * The text of a class expression of the row.
 * @param position The place of the expression among those of the row.
 */
function input(position = 0): HTMLElement {
	return inputs()[position];
}

/**
 * The text of a field, its pills written as their names.
 * @param field The field.
 */
function textOf(field: HTMLElement = input()): string {
	return getEditableText(field);
}

/**
 * Type into a field until it holds a text, the caret at its end, as the user does.
 * @param text The text.
 * @param field The field.
 */
async function typeText(text: string, field: HTMLElement = input()): Promise<void> {
	await act(async () => {
		field.focus();
		field.textContent = text;
		document.getSelection()!.setBaseAndExtent(field, field.childNodes.length, field, field.childNodes.length);
		fireEvent.input(field);
	});
}

/**
 * Wait until typing rests and the host answered.
 */
async function rest(): Promise<void> {
	await act(async () => new Promise(resolve => setTimeout(resolve, 150)));
}

/**
 * The labels of the pills of a field.
 * @param field The field.
 */
function pillsOf(field: Element = input()): string[] {
	return Array.from(field.querySelectorAll('.resource-value')).map(pill => pill.textContent ?? '');
}

describe('ManchesterField', () => {
	it('shows each class expression of a row that only reads as its own text, named classes as pills', () => {
		renderList(createCardBody([THING, RESTRICTION, expressionView('s', 'Thing and Cheese')]), undefined, false);

		const texts = Array.from(row().querySelectorAll('.manchester-text'));

		expect(texts.map(text => text.textContent)).toEqual(['has topping some Cheese', 'Thing and Cheese']);
		expect(pillsOf(texts[0])).toEqual(['has topping', 'Cheese']);
		expect(row().querySelector('.resource-value-list')?.textContent).toBe('Thing');
		expect(row().querySelector('.nested-card')).toBeNull();
	});

	it('edits each blank node of an edited row in a field of its own, among the pills of the box', () => {
		renderList(createCardBody([THING, RESTRICTION, expressionView('s', 'Thing and Cheese')]));

		expect(inputs().map(field => textOf(field))).toEqual(["'has topping' some Cheese", 'Thing and Cheese']);
		expect(pillsOf()).toEqual(['has topping', 'Cheese']);
		expect(input().querySelector('.manchester-pill')?.getAttribute('contenteditable')).toBe('false');
		expect(inputs().every(field => field.closest('.resource-values-block') !== null)).toBe(true);
	});

	it('shows a blank node that is no class expression as its nested card', () => {
		renderList(createCardBody([RESTRICTION, { ...expressionView('x', ''), manchester: undefined }]));

		expect(inputs()).toHaveLength(1);
		expect(row().querySelectorAll('.resource-values-block .nested-card, .resource-values-block .resource-card')).not.toHaveLength(0);
	});

	it('writes the typed text in place of its value, keeping the other values as they are written', async () => {
		const added = RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Food`);
		const { host, requests } = renderList(createCardBody([THING, RESTRICTION]), () => ({ values: [{ kind: 'term', term: added }], expressions: [{ text: 'Food', tokens: [] }], tokens: [], problems: [] }));

		await typeText('Food');
		await pressKeys(input(), 'Enter');

		expect(requests[requests.length - 1]).toMatchObject({ subject: TEST_SUBJECT, predicate: RDFS.subClassOf, kind: 'class', text: 'Food', anchor: 120 });
		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: 110 }, { kind: 'term', term: added }] }]);
	});

	it('removes the value whose text is emptied', async () => {
		const { host } = renderList(createCardBody([THING, RESTRICTION]));

		await typeText('');
		await pressKeys(input(), 'Enter');

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: 110 }] }]);
	});

	it('starts a new class expression with [ and writes it after the others', async () => {
		const node: StatementValue = { kind: 'node', statements: [{ predicate: OWL.onProperty, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}hasTopping`) }] }] };
		const { host, requests } = renderList(createCardBody([THING, RESTRICTION]), request => ({ values: [node], expressions: [{ text: request.text, tokens: [] }], tokens: [], problems: [] }));

		await act(async () => fireEvent.keyDown(within(row()).getByLabelText('New value'), { key: '[' }));

		expect(inputs()).toHaveLength(2);
		expect(document.activeElement).toBe(input(1));

		await typeText("'has topping' some Thing", input(1));
		await pressKeys(input(1), 'Enter');

		expect(requests[requests.length - 1].anchor).toBeUndefined();
		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: 110 }, { kind: 'existing', anchor: 120 }, node] }]);
		expect(textOf(input(1))).toBe("'has topping' some Thing");
	});

	it('writes a new class expression when the focus leaves the row before its text is read', async () => {
		const node: StatementValue = { kind: 'node', statements: [{ predicate: OWL.onProperty, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}hasTopping`) }] }] };
		const { host } = renderList(createCardBody([THING]), request => ({ values: [node], expressions: [{ text: request.text, tokens: [] }], tokens: [], problems: [] }));

		await act(async () => fireEvent.keyDown(within(row()).getByLabelText('New value'), { key: '[' }));
		await typeText("'has topping' some Thing");
		await act(async () => {
			fireEvent.blur(input(), { relatedTarget: null });
			fireEvent.focusOut(input(), { relatedTarget: null });
		});
		await rest();

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: 110 }, node] }]);
	});

	it('keeps the name being typed as text, and turns it into its pill once typing moves on', async () => {
		renderList(createCardBody([RESTRICTION]));

		await typeText('Thing and Thing');
		await rest();

		expect(pillsOf()).toEqual(['Thing']);

		await typeText('Thing and Thing ');
		await rest();

		expect(pillsOf()).toEqual(['Thing', 'Thing']);
		expect(textOf()).toBe('Thing and Thing ');
	});

	it('turns a pill back into its name on a double click', async () => {
		renderList(createCardBody([RESTRICTION]));

		await act(async () => fireEvent.doubleClick(input().querySelector('.manchester-pill')!));

		expect(pillsOf()).toEqual(['Cheese']);
		expect(textOf()).toBe("'has topping' some Cheese");
	});

	it('keeps text with problems and shows the problem instead of writing it', async () => {
		const { host } = renderList(createCardBody([RESTRICTION]), () => ({ tokens: [], problems: [{ range: { start: 6, end: 11 }, message: "'Pizzz' names no entity" }] }));

		await typeText('Thing Pizzz');
		await pressKeys(input(), 'Enter');

		expect(host.submitted).toEqual([]);
		expect(within(row()).getByRole('alert').textContent).toMatch(/names no entity/);
		expect(textOf()).toBe('Thing Pizzz');
		expect(input().querySelector('.has-problem')?.textContent).toBe('Pizzz');
	});

	it('starts a new line on Shift+Enter', async () => {
		renderList(createCardBody([RESTRICTION]));

		await typeText('Thing and');
		await pressKeys(input(), { key: 'Enter', shiftKey: true });

		expect(textOf()).toBe('Thing and\n');
	});

	it('gives up the typed text on Escape', async () => {
		const { host } = renderList(createCardBody([RESTRICTION]));

		await typeText('Thing and');
		await pressKeys(input(), 'Escape');

		expect(textOf()).toBe("'has topping' some Cheese");
		expect(host.submitted).toEqual([]);
	});

	it('offers the keywords that fit at the caret on Ctrl+Space and writes the one picked', async () => {
		renderList(createCardBody([RESTRICTION]), request => ({ tokens: [], problems: [], completion: { range: { start: request.caret ?? 0, end: request.caret ?? 0 }, expects: [], keywords: ['and', 'or'] } }));

		await typeText('Cheese ');
		await pressKeys(input(), { key: ' ', ctrlKey: true });

		// The list is a popover, which jsdom does not show in the top layer.
		const options = Array.from(document.querySelectorAll('.manchester-completion-list > .combobox-option'));

		expect(options.map(option => option.textContent)).toEqual(['and', 'or']);

		await pressKeys(input(), 'ArrowDown', 'Enter');

		expect(textOf()).toBe('Cheese or ');
		expect(document.querySelector('.manchester-completion-list')).toBeNull();
	});
});
