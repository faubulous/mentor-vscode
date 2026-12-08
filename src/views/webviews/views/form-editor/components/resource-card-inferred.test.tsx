// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import { RDFS } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { pressKeys, renderWebview } from '@src/utilities/mocks/webview-test-utils';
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

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * A menu that stays closed, for a title bar whose menu is not opened.
 */
const ClosedMenu: MenuControl = { buttonRef: { current: null }, openAtButton: () => undefined, openAtPoint: () => undefined, toggleAtButton: () => undefined, openOnContextMenu: () => undefined, close: () => undefined };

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
	it('shows an inferred value in italics after the asserted values of its row, and a property only inferred', () => {
		renderCard();

		const pills = Array.from(titleTypes().querySelectorAll('.value-pill'));

		expect(pills.map(pill => [pill.textContent, pill.classList.contains('is-inferred')])).toEqual([['Class', false], ['Named individual', true]]);
		expect(rowOf('rdfs:seeAlso').querySelector('.value-pill.is-inferred')?.textContent).toBe('Oak');
	});

	it('edits the asserted values of a row next to an inferred one, which only reads, and adds asserted values to a property only inferred', async () => {
		const editing = new EditingController(createEditingHostStub());

		renderCard({ readOnly: false, editing, resources: [] });

		const types = titleTypes();
		const inferred = within(types).getByText('Named individual').closest('.value-pill')!;

		const field = within(types).getByLabelText('New value');

		expect(types.classList.contains('is-editable')).toBe(true);
		expect(inferred.classList.contains('is-inferred')).toBe(true);
		expect(inferred.closest('.resource-values')).toBe(types.querySelector('.resource-values'));

		// The caret and the selection take the inferred pill as they take the asserted one, but only the asserted one is removed.
		await act(async () => field.focus());
		await pressKeys(field, { key: 'Home', shiftKey: true });

		expect(within(types).getByText('Class').closest('.is-selected')).not.toBeNull();
		expect(inferred.closest('.is-selected')).not.toBeNull();

		await pressKeys(field, { key: 'Backspace' });

		expect(within(types).queryByText('Class')).toBeNull();
		expect(within(types).getByText('Named individual')).toBeTruthy();
		expect(rowOf('rdfs:seeAlso').classList.contains('is-editable')).toBe(true);
		expect(within(rowOf('rdfs:seeAlso')).getByLabelText('New value')).toBeTruthy();
		// Its predicate is a field that only reads, as it has no statement to rename; its handle opens
		// its menu but does not move it, and it has no × to remove it.
		expect(within(rowOf('rdfs:seeAlso')).getByLabelText('Predicate').getAttribute('aria-readonly')).toBe('true');
		expect(rowOf('rdfs:seeAlso').querySelector('.row-handle')?.getAttribute('draggable')).toBe('false');
		expect(rowOf('rdfs:seeAlso').querySelector('.row-remove')).toBeNull();
	});

	it('shows the inferred type of an untyped nested node as a pill that is no link, as those edited are not', () => {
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

		const pill = screen.getByText('Class').closest('.value-pill')!;

		expect(pill.classList.contains('is-inferred')).toBe(true);
		expect(pill.getAttribute('role')).toBeNull();
	});

	it('leaves the inferred values and the properties only inferred out where the view hides them', () => {
		renderCard({ showInferred: false });

		expect(within(titleTypes()).queryByText('Named individual')).toBeNull();
		expect(screen.queryByRole('group', { name: 'rdfs:seeAlso' })).toBeNull();
	});
});

describe('ResourceCardTitleBar, with the types the reasoner infers', () => {
	/**
	 * Render the title bar of the collapsed card of the tree.
	 * @param showInferred Whether the view shows what is inferred.
	 * @returns The types the header names.
	 */
	function typesOf(showInferred: boolean): HTMLElement {
		const { container } = renderWebview(
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {}, showInferred }}>
				<ResourceCardTitleBar cardHeader={TREE} expanded={false} nestedCollapsed={false} onToggle={() => undefined} onToggleNested={() => undefined} actions={{}} menu={ClosedMenu} />
			</FormEditorContext.Provider>
		);

		return container.querySelector<HTMLElement>('.resource-card-types')!;
	}

	it('shows the inferred types as pills after the asserted ones, in italics', () => {
		const types = typesOf(true);

		expect(Array.from(types.querySelectorAll('.value-pill')).map(pill => pill.textContent)).toEqual(['Class', 'Named individual']);
		expect(types.querySelector('.value-pill.is-inferred')?.textContent).toBe('Named individual');
	});

	it('shows the asserted types only where the view hides what is inferred', () => {
		expect(Array.from(typesOf(false).querySelectorAll('.value-pill')).map(pill => pill.textContent)).toEqual(['Class']);
	});
});

describe('CompactResourceCard, with the statements the reasoner infers', () => {
	/**
	 * Render the compact card of the tree, whose pinned property the reasoner infers.
	 * @param showInferred Whether the view shows what is inferred.
	 * @returns The card.
	 */
	function compactCardOf(showInferred: boolean): HTMLElement {
		const pins = [{ predicate: RdfDataFactory.namedNode(RDFS.seeAlso), scope: 'workspace' as const }];
		const dataService = createResourceDataServiceStub([cardBodyWithInferences()]);
		const { container } = renderWebview(
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {}, showInferred }}>
				<CompactResourceCard cardHeader={{ ...TREE, pins }} dataService={dataService} />
			</FormEditorContext.Provider>
		);

		return container.querySelector<HTMLElement>('.resource-card.is-compact')!;
	}

	it('shows the inferred types and the inferred values of the pinned properties in italics', () => {
		const card = compactCardOf(true);

		expect(card.querySelector('.compact-card-title-bar .value-pill.is-inferred')?.textContent).toBe('Named individual');
		expect(card.querySelector('.pinned-property-values .value-pill.is-inferred')?.textContent).toBe('Oak');
	});

	it('leaves them out where the view hides what is inferred', () => {
		const card = compactCardOf(false);

		expect(Array.from(card.querySelectorAll('.compact-card-title-bar .value-pill')).map(pill => pill.textContent)).toEqual(['Class']);
		expect(card.querySelector('.pinned-properties-list')).toBeNull();
	});
});
