// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { RDF, RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { renderWebview, typeInto } from '@src/utilities/mocks/webview-test-utils';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { PinnedProperty, PredicateData } from '../form-editor-model';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * The label pinned for every resource.
 */
const LABEL_PIN: PinnedProperty = { predicate: RdfDataFactory.namedNode(RDFS.label), scope: 'workspace' };

/**
 * Render the card of a resource with the given properties, edited.
 * @param properties The properties of the resource.
 * @param expanded Whether the card is expanded.
 */
function renderCard(properties: PredicateData[], expanded = true) {
	const host = createEditingHostStub();
	const cardBody = withAnchors(createTestCardBody(properties));
	const listItem = createResourceListItem('Oak', { subject: TEST_SUBJECT, types: createTypePills('Tree'), pins: [LABEL_PIN] });
	const context: FormEditorContextValue = {
		readOnly: false,
		editing: new EditingController(host),
		namespaces: NAMESPACES,
		languageTags: {},
		resources: [],
		labelPredicates: [RdfDataFactory.namedNode(RDFS.label)]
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
 * The row of the types the expanded card leads with.
 */
function typesRow(): HTMLElement {
	return screen.getByRole('group', { name: 'Type' });
}

describe('ResourceCard, its types', () => {
	it('shows the types of a collapsed card as pills in its title bar, and its label under it in the content', () => {
		const { titleBar } = renderCard(OAK, false);
		const types = within(titleBar).getByRole('group', { name: 'Types' });

		expect(within(types).getByText('Tree').closest('.value-pill')).not.toBeNull();
		expect(titleBar.nextElementSibling?.querySelector('.resource-card-label')?.textContent).toBe('Oak');
	});

	it('leads the rows of an expanded card with the row of its types, named type, then the pinned label, the title bar showing no types', () => {
		const { titleBar } = renderCard(OAK);
		const types = typesRow();
		const rows = Array.from(document.querySelectorAll('.resource-card-body .statement-list > .statement-line')).map(row => row.getAttribute('aria-label'));

		expect(types.classList.contains('is-types-row')).toBe(true);
		expect(types.querySelector('.statement-predicate')?.textContent).toBe('type');
		expect(within(types).getByText('Tree').closest('.value-pill')).not.toBeNull();
		expect(rows).toEqual(['Type', 'rdfs:label', 'ex:p']);
		expect(titleBar.querySelector('.value-pill')).toBeNull();
		// The label the card is titled by is shown in the size of a title, the title bar showing none.
		expect(document.querySelector('.statement-line.is-card-label')?.getAttribute('aria-label')).toBe('rdfs:label');
		expect(titleBar.querySelector('.resource-card-label')).toBeNull();
	});

	it('removes a type by Delete on its pill, which has no remove button, and writes the types as the row is left', async () => {
		const { host } = renderCard(OAK);
		const types = typesRow();
		const field = within(types).getByLabelText('New value');

		typeInto(field, 'ex:Plant');
		fireEvent.keyDown(field, { key: 'Enter' });
		expect(within(types).queryByLabelText('Remove Tree')).toBeNull();
		fireEvent.keyDown(within(types).getByText('Tree').closest('.value-pill')!, { key: 'Delete' });
		await act(async () => {
			fireEvent.focusOut(types, { relatedTarget: null });
		});

		expect(host.submitted.map(record => record.operations)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDF.type, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`) }] }]]);
	});

	it('offers the input of the type of a resource without one at once, in the row of its types, without a link', async () => {
		renderCard([createProperty('ex:p', [createIriView('ex:A', 'A')])]);
		const types = typesRow();

		expect(within(types).queryByRole('button', { name: 'Choose type' })).toBeNull();
		// The input shows no hint.
		expect(within(types).getByLabelText('New value').getAttribute('placeholder')).toBe('');
		expect(screen.queryByRole('group', { name: 'Label' })).toBeNull();
	});
});
