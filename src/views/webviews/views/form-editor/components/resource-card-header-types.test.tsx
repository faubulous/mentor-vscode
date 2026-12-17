// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { RDF, RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { applyValueText, renderWebview, typeValueText } from '@src/utilities/mocks/webview-test-utils';
import { ClassExpressionServiceStub } from '@src/utilities/mocks/class-expression-service-stub';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { PredicateData, PropertyGroupData } from '../form-editor-model';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * Render the card of a resource with the given properties, edited.
 * @param properties The properties of the resource.
 * @param expanded Whether the card is expanded.
 * @param propertyGroups The groups the rows are sorted into; none by default.
 */
function renderCard(properties: PredicateData[], expanded = true, propertyGroups: PropertyGroupData[] = []) {
	const host = createEditingHostStub();
	const cardBody = withAnchors(createTestCardBody(properties));
	const listItem = createResourceListItem('Oak', { subject: TEST_SUBJECT, types: createTypePills('Tree') });
	const context: FormEditorContextValue = {
		readOnly: false,
		editing: new EditingController(host),
		namespaces: NAMESPACES,
		languageTags: {},
		resources: [],
		labelPredicates: [RdfDataFactory.namedNode(RDFS.label)],
		propertyGroups,
		classExpressions: ClassExpressionServiceStub.of(cardBody)
	};

	renderWebview(
		<FormEditorContext.Provider value={context}>
			<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody])} expanded={expanded} onToggle={() => undefined} />
		</FormEditorContext.Provider>
	);

	return { host, titleBar: document.querySelector<HTMLElement>('.resource-card-title-bar')! };
}

/**
 * The properties of an oak: its type, a property and its label, written in that order.
 */
const OAK = [
	createProperty('rdf:type', [createIriView('ex:Tree', 'Tree')]),
	createProperty('ex:p', [createIriView('ex:A', 'A')]),
	createProperty('rdfs:label', [createLiteralView('Oak')])
];

/**
 * Groups of the label, of the type and of the rest, in that order.
 */
const GROUPS: PropertyGroupData[] = [
	{ name: 'Naming', predicates: [RDFS.label] },
	{ name: 'Logic', predicates: [RDF.type] },
	{ name: 'Properties', predicates: [] }
];

/**
 * The names of the rows of the list of the expanded card, in the order shown.
 * @returns The names.
 */
function rowNames(): (string | null)[] {
	return Array.from(document.querySelectorAll('.resource-card-body .statement-list > .statement-line')).map(row => row.getAttribute('aria-label'));
}

/**
 * The row of the types of the expanded card.
 */
function typesRow(): HTMLElement {
	return screen.getByRole('group', { name: 'Type' });
}

describe('ResourceCard, its types', () => {
	it('shows the types of a collapsed card as the icon in its title bar, and its label after it', () => {
		const { titleBar } = renderCard(OAK, false);

		expect(within(titleBar).getByRole('img', { name: 'Tree' }).classList.contains('type-icon')).toBe(true);
		expect(titleBar.querySelector('.type-icon + .resource-card-label')?.textContent).toBe('Oak');
	});

	it('leads the rows of an expanded card without groups with the row of its types, named type, the others following in document order, and names the card by its IRI in its title bar', () => {
		const { titleBar } = renderCard(OAK);
		const types = typesRow();

		expect(types.classList.contains('is-types-row')).toBe(true);
		expect(types.querySelector('.statement-predicate')?.textContent).toBe('type');
		expect(within(types).getByText('Tree').closest('.value-text-editor')).not.toBeNull();
		expect(rowNames()).toEqual(['Type', 'ex:p', 'rdfs:label']);
		expect(document.querySelector('.statement-line.is-group-start')).toBeNull();
		// The label the card is titled by is shown in the size of a title, in its row; the title bar names the card by its IRI.
		expect(document.querySelector('.statement-line.is-card-label')?.getAttribute('aria-label')).toBe('rdfs:label');
		expect(titleBar.querySelector('.type-icon + .resource-card-iri')?.getAttribute('title')).toBe(TEST_SUBJECT.value);
		expect(titleBar.querySelector('.resource-card-label')).toBeNull();
		expect(titleBar.querySelector('.is-types-row')).toBeNull();
	});

	it('sorts the rows of an expanded card into its groups, the label leading its group and the row of the types its own, and sets apart the rows that start a group', () => {
		renderCard([...OAK, createProperty('rdfs:comment', [createLiteralView('A tree.')])], true, [
			{ name: 'Naming', predicates: [RDFS.comment, RDFS.label] },
			...GROUPS.slice(1)
		]);

		expect(rowNames()).toEqual(['rdfs:label', 'rdfs:comment', 'Type', 'ex:p']);
		expect(Array.from(document.querySelectorAll('.statement-line.is-group-start')).map(row => row.getAttribute('aria-label'))).toEqual(['Type', 'ex:p']);
	});

	it('puts the row of the types of a resource without one where its group stands, asking for the type', () => {
		renderCard([createProperty('ex:p', [createIriView('ex:A', 'A')]), createProperty('rdfs:label', [createLiteralView('Oak')])], true, GROUPS);

		expect(rowNames()).toEqual(['rdfs:label', 'Type', 'ex:p']);
		expect(within(typesRow()).getByLabelText('Values')).not.toBeNull();
	});

	it('replaces the types by those typed into the text of the row, written as the text is applied', async () => {
		const { host } = renderCard(OAK);
		const editor = within(typesRow()).getByLabelText('Values');

		await typeValueText(editor, 'ex:Plant');
		await applyValueText(editor);

		expect(host.submitted.map(record => record.operations)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDF.type, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`) }] }]]);
	});

	it('offers the text of the type of a resource without one at once, in the row of its types, without a link', async () => {
		renderCard([createProperty('ex:p', [createIriView('ex:A', 'A')])]);
		const types = typesRow();

		expect(within(types).queryByRole('button', { name: 'Choose type' })).toBeNull();
		// The text shows no placeholder.
		expect(within(types).getByLabelText('Values').getAttribute('data-placeholder')).toBeNull();
		expect(screen.queryByRole('group', { name: 'Label' })).toBeNull();
	});
});
