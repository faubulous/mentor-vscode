// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, fireEvent, within } from '@testing-library/react';
import { RDF, RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { renderWebview, typeInto, typeValueText } from '@src/utilities/mocks/webview-test-utils';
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
const NODE_VIEW: TermData = { term: NODE, editable: true, nested: { term: NODE, propertyCount: 1 } };

/**
 * The card: a resource it sees also, anchored at 110, and a comment that is a blank node only.
 */
const CARD_BODY = withAnchors(createTestCardBody([
	createProperty('rdfs:seeAlso', [createIriView('ex:Plant', 'Plant')]),
	createProperty('rdfs:comment', [NODE_VIEW])
]));

/**
 * The blank node.
 */
const NODE_CARD_BODY: ResourceCardBodyData = withAnchors({ subject: NODE, predicates: [createProperty('rdfs:label', [createLiteralView('Leaf')])] });

/**
 * Render the card, edited.
 */
function renderCard() {
	const host = createEditingHostStub();
	const editing = new EditingController(host);
	const context: FormEditorContextValue = { readOnly: false, editing, namespaces: NAMESPACES, languageTags: {}, resources: [], classExpressions: ClassExpressionServiceStub.of(CARD_BODY, NODE_CARD_BODY) };

	renderWebview(
		<FormEditorContext.Provider value={context}>
			<StatementList cardBody={CARD_BODY} stale={false} dataService={createResourceDataServiceStub([CARD_BODY, NODE_CARD_BODY])} depth={0} visited={[CARD_BODY.subject]} />
		</FormEditorContext.Provider>
	);

	return { host };
}

/**
 * The row of a predicate of the card itself.
 */
function rowOf(label: string): HTMLElement {
	return Array.from(document.querySelectorAll<HTMLElement>(`.statement-line[aria-label="${label}"]`)).find(row => row.closest('.resource-card.is-nested') === null)!;
}

/**
 * The text of the values of a row of the card itself.
 */
function valuesOf(row: HTMLElement): HTMLElement | undefined {
	return Array.from(row.querySelectorAll<HTMLElement>('[aria-label="Values"]')).find(editor => editor.closest('.resource-card.is-nested') === null);
}

/**
 * Start a new blank node in a row, as typing `[` into its empty text of values does.
 * @returns The nested card of the new node.
 */
async function startNode(row: HTMLElement): Promise<HTMLElement> {
	const editor = valuesOf(row)!;

	await typeValueText(editor, '');
	await act(async () => {
		fireEvent.keyDown(editor, { key: '[' });
	});

	return within(row).getByRole('group', { name: 'New blank node' });
}

/**
 * Move the focus out of a field to nowhere, as tabbing away from the card does.
 */
async function leave(field: HTMLElement): Promise<void> {
	await act(async () => {
		fireEvent.focusOut(field, { relatedTarget: null });
	});
}

describe('StatementList, with new blank nodes', () => {
	it('starts a new blank node with [, asks for its type, and writes it with the type when the row is left', async () => {
		const { host } = renderCard();
		const row = rowOf('rdfs:seeAlso');
		const card = await startNode(row);
		// The type of the new node is picked in a box of its own.
		const input = within(card).getByLabelText('New value');

		expect(input.getAttribute('placeholder')).toBe('');

		typeInto(input, 'ex:Leaf');
		fireEvent.keyDown(input, { key: 'Enter' });
		await leave(input);

		expect(host.submitted.map(record => record.operations)).toEqual([[{
			op: 'setValues',
			subject: TEST_SUBJECT,
			predicate: RDFS.seeAlso,
			values: [
				{ kind: 'existing', anchor: 110 },
				{ kind: 'node', statements: [{ predicate: RDF.type, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Leaf`) }] }] }
			]
		}]]);
	});

	it('drops a new blank node without a type when the row is left, also after Escape left the node for the row, writing no node', async () => {
		const { host } = renderCard();
		const row = rowOf('rdfs:seeAlso');

		await leave(within(await startNode(row)).getByLabelText('New value'));

		expect(within(row).queryByRole('group', { name: 'New blank node' })).toBeNull();

		fireEvent.keyDown(within(await startNode(row)).getByLabelText('New value'), { key: 'Escape' });

		expect(document.activeElement).toBe(row);

		await leave(row);

		expect(within(row).queryByRole('group', { name: 'New blank node' })).toBeNull();
		expect(host.submitted.flatMap(submission => submission.operations).flatMap(operation => 'values' in operation ? operation.values : [])).toEqual([]);
	});

	it('keeps the text of the values after a row of blank nodes only, as after any values, with no Add value', () => {
		renderCard();
		const row = rowOf('rdfs:comment');

		expect(valuesOf(row)).toBeDefined();
		expect(within(row).queryByRole('button', { name: 'Add value' })).toBeNull();
	});
});
