// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { RDFS } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { renderWebview } from '@src/utilities/mocks/webview-test-utils';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { TEST_NAMESPACES, TEST_SUBJECT, createIriView, createProperty, createSampleCardBody, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { PredicateData, ResourceCardBodyData, TermData } from '../form-editor-model';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';
import { MenuControl } from '../hooks/use-menu';
import { ResourceCardTitleBar } from './resource-card-title-bar';
import { CompactResourceCard } from './compact-resource-card';
import { getValueTextOf } from './value-text-editable';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * A menu that stays closed, for a title bar whose menu is not opened.
 */
const ClosedMenu: MenuControl = { buttonRef: { current: null }, openAtButton: () => undefined, openAtPoint: () => undefined, openBelow: () => undefined, toggleAtButton: () => undefined, openOnContextMenu: () => undefined, close: () => undefined };

const TREE = createResourceListItem('Tree', { subject: TEST_SUBJECT, types: createTypePills('Class'), inferredTypes: createTypePills('Named individual') });

/**
 * A value the reasoner infers.
 * @param prefixedName The prefixed name of the value.
 * @param label The label of the value.
 * @returns The value.
 */
function inferredView(prefixedName: string, label: string): TermData {
	return { ...createIriView(prefixedName, label), editable: false, inferred: true };
}

/**
 * The statements of the tree, written and anchored, with a type and a property the reasoner infers.
 */
function cardBodyWithInferences(): ResourceCardBodyData {
	const [types, ...others] = withAnchors(createSampleCardBody()).predicates;

	return createTestCardBody([
		{ ...types, values: [...types.values, inferredView('owl:NamedIndividual', 'Named individual')] },
		...others,
		// The host writes no predicate of values only inferred, which it marks as not editable.
		_notWritten(createProperty('rdfs:seeAlso', [inferredView('ex:Oak', 'Oak')]))
	]);
}

/**
 * A property whose predicate the document does not write, as the host gives a property of values
 * only inferred.
 * @param property The property.
 * @returns The property with a predicate that is not editable.
 */
function _notWritten(property: PredicateData): PredicateData {
	return { ...property, predicate: { ...property.predicate, editable: false } };
}

/**
 * Render the expanded card of the tree, editable or not, with the inferred statements shown or not.
 * @param context The fields of the context.
 */
function renderCard(context: Partial<FormEditorContextValue> = {}) {
	const dataService = createResourceDataServiceStub([cardBodyWithInferences()]);

	return renderWebview(
		<FormEditorContext.Provider value={{ readOnly: true, namespaces: NAMESPACES, languageTags: {}, labelPredicates: [RdfDataFactory.namedNode(RDFS.label)], ...context }}>
			<ResourceCard cardHeader={TREE} dataService={dataService} expanded onToggle={() => undefined} />
		</FormEditorContext.Provider>
	);
}

/**
 * The row of a predicate in the first card.
 * @param label The label of the row.
 * @returns The row.
 */
function rowOf(label: string): HTMLElement {
	return screen.getAllByRole('group', { name: label })[0];
}

/**
 * The types in the title bar of the first card.
 * @returns The types.
 */
function titleTypes(): HTMLElement {
	return screen.getAllByRole('group', { name: 'Type' })[0];
}

describe('ResourceCard, with the statements the reasoner infers', () => {
	it('shows an inferred value in italics after the asserted values of its row, on their line, and a property only inferred', () => {
		renderCard();

		const texts = Array.from(titleTypes().querySelectorAll('.value-text'));
		const inferred = titleTypes().querySelector('.value-text-inferred');

		expect(texts.map(text => text.textContent)).toEqual(['Class, Named individual']);
		expect(inferred?.textContent).toBe(', Named individual');
		expect(inferred?.classList.contains('is-inferred')).toBe(true);
		expect(rowOf('rdfs:seeAlso').querySelector('.value-text.is-inferred')?.textContent).toBe('Oak');
	});

	it('edits the asserted values of a row as its text, the inferred ones after it only reading, and adds asserted values to a property only inferred', async () => {
		const editing = new EditingController(createEditingHostStub());

		renderCard({ readOnly: false, editing, resources: [] });

		const types = titleTypes();
		const editor = within(types).getByLabelText('Values');
		const inferred = within(types).getByText('Named individual').closest('.value-text-inferred')!;

		expect(types.classList.contains('is-editable')).toBe(true);
		expect(getValueTextOf(editor)).toBe('Class');
		// The inferred values follow the text on its line, but are no part of it and cannot be edited.
		expect(editor.contains(inferred)).toBe(true);
		expect(inferred.getAttribute('contenteditable')).toBe('false');
		expect(rowOf('rdfs:seeAlso').classList.contains('is-editable')).toBe(true);
		expect(within(rowOf('rdfs:seeAlso')).getByLabelText('Values')).toBeTruthy();
		// Its predicate is a field that only reads, as it has no statement to rename; it cannot be
		// dragged, and it has no × to remove it.
		expect(within(rowOf('rdfs:seeAlso')).getByLabelText('Predicate').getAttribute('aria-readonly')).toBe('true');
		expect(rowOf('rdfs:seeAlso').querySelector('.statement-predicate')?.getAttribute('draggable')).not.toBe('true');
		expect(rowOf('rdfs:seeAlso').querySelector('.row-remove')).toBeNull();
	});

	it('shows the inferred type of an untyped nested node as a text without links, as the names edited are none', async () => {
		const editing = new EditingController(createEditingHostStub());
		const node = RdfDataFactory.blankNode('n0');
		const nodeBody: ResourceCardBodyData = { subject: node, predicates: [createProperty('rdf:type', [inferredView('owl:Class', 'Class')]), ...withAnchors(createTestCardBody([createProperty('rdfs:label', [{ term: RdfDataFactory.literal('Node'), editable: true }])])).predicates] };
		const outer = withAnchors(createTestCardBody([createProperty('ex:part', [{ term: node, editable: true, nested: { term: node, propertyCount: 2 } }])]));
		const dataService = createResourceDataServiceStub([outer, nodeBody]);

		renderWebview(
			<FormEditorContext.Provider value={{ readOnly: false, editing, resources: [], namespaces: NAMESPACES, languageTags: {} }}>
				<ResourceCard cardHeader={TREE} dataService={dataService} expanded onToggle={() => undefined} />
			</FormEditorContext.Provider>
		);

		await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Expand' })));

		const text = screen.getByText('Class').closest('.value-text')!;

		expect(text.classList.contains('is-inferred')).toBe(true);
		expect(text.classList.contains('has-links')).toBe(false);
	});

	it('leaves the inferred values and the properties only inferred out where the view hides them', () => {
		renderCard({ showInferred: false });

		expect(within(titleTypes()).queryByText('Named individual')).toBeNull();
		expect(screen.queryByRole('group', { name: 'rdfs:seeAlso' })).toBeNull();
	});
});

describe('ResourceCardTitleBar, with the types the reasoner infers', () => {
	it('names the asserted types in the icon of a collapsed card, whatever the view shows of what is inferred', () => {
		for (const showInferred of [true, false]) {
			const { container, unmount } = renderWebview(
				<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {}, showInferred }}>
					<ResourceCardTitleBar cardHeader={TREE} expanded={false} onToggle={() => undefined} actions={{}} menu={ClosedMenu} />
				</FormEditorContext.Provider>
			);

			expect(container.querySelector('.type-icon')?.getAttribute('aria-label')).toBe('Class');

			unmount();
		}
	});
});

describe('CompactResourceCard, with the statements the reasoner infers', () => {
	/**
	 * Render the compact card of the tree, whose types the reasoner infers in part.
	 * @param showInferred Whether the view shows what is inferred.
	 * @returns The card.
	 */
	function compactCardOf(showInferred: boolean): HTMLElement {
		const { container } = renderWebview(
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {}, showInferred }}>
				<CompactResourceCard cardHeader={TREE} />
			</FormEditorContext.Provider>
		);

		return container.querySelector<HTMLElement>('.resource-card.is-compact')!;
	}

	it('shows the inferred types in italics', () => {
		const card = compactCardOf(true);

		expect(card.querySelector('.compact-card-title-bar .resource-value.is-inferred')?.textContent).toBe('Named individual');
	});

	it('leaves them out where the view hides what is inferred', () => {
		const card = compactCardOf(false);

		expect(Array.from(card.querySelectorAll('.compact-card-title-bar .resource-value')).map(pill => pill.textContent)).toEqual(['Class']);
	});
});
