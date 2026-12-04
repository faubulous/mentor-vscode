// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RDFS, XSD } from '@faubulous/mentor-rdf';
import { chooseMenuItem, renderWebview } from '@src/utilities/mocks/webview-test-utils';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { TEST_NAMESPACES, createIriView, createLiteralView, createProperty, createTestCardBody } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { PinnedProperty, ResourceListItemData, TermData } from '../form-editor-model';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const EX = TEST_NAMESPACES.ex;

/**
 * The pins of the card: a resource pinned for everyone, a number and the comment pinned for oneself.
 */
const PINS: PinnedProperty[] = [
	{ predicate: RdfDataFactory.namedNode(`${EX}p`), scope: 'workspace' },
	{ predicate: RdfDataFactory.namedNode(`${EX}count`), scope: 'user' },
	{ predicate: RdfDataFactory.namedNode(RDFS.comment), scope: 'workspace' },
	{ predicate: RdfDataFactory.namedNode(`${EX}missing`), scope: 'workspace' }
];

/**
 * The statements of the resource of the card.
 */
const CARD_BODY = createTestCardBody([
	createProperty('rdfs:label', [createLiteralView('Apple tree')]),
	createProperty('ex:p', [createIriView('ex:A', 'A')]),
	createProperty('ex:count', [{ term: RdfDataFactory.literal('42', RdfDataFactory.namedNode(XSD.integer)), editable: true }]),
	createProperty('rdfs:comment', [createLiteralView('A tree bearing apples')])
]);

/**
 * Render the card of the resource with the pins given, recording the callbacks of the form.
 * @param listItem What the list item adds or replaces.
 * @param expanded Whether the card is expanded.
 * @param loaded Whether the statements of the resource are at hand.
 */
function renderCard(listItem: Partial<ResourceListItemData> = {}, expanded = false, loaded = true) {
	const onToggle = vi.fn();
	const onSetPin = vi.fn();
	const resource = createResourceListItem('Tree', { subject: CARD_BODY.subject, label: 'Apple tree', description: 'A tree bearing apples', typeIri: `${EX}Tree`, pins: PINS, ...listItem });
	const dataService = createResourceDataServiceStub(loaded ? [CARD_BODY] : []);
	const context: FormEditorContextValue = {
		readOnly: true,
		namespaces: [],
		languageTags: {},
		labelPredicates: [RdfDataFactory.namedNode(RDFS.label)],
		descriptionPredicates: [RdfDataFactory.namedNode(RDFS.comment)],
		pinScopes: ['user', 'workspace'],
		onSetPin
	};

	const result = renderWebview(
		<FormEditorContext.Provider value={context}>
			<ResourceCard cardHeader={resource} dataService={dataService} expanded={expanded} onToggle={onToggle} />
		</FormEditorContext.Provider>
	);

	return { ...result, onToggle, onSetPin, dataService, resource };
}

describe('ResourceCard, its pins', () => {
	it('asks for the statements of a collapsed card with pins', () => {
		const { dataService } = renderCard({}, false, false);

		expect(dataService.requested).toEqual([CARD_BODY.subject]);
	});

	it('shows the pinned properties a collapsed card has as fields, the description among them', () => {
		const { container } = renderCard();
		const fields = Array.from(container.querySelectorAll<HTMLElement>('.pinned-property'));

		expect(fields.map(field => field.querySelector('.pinned-property-caption')?.textContent)).toEqual(['ex:p', 'ex:count', 'rdfs:comment']);
		expect(fields[0].querySelector('.value-pill-label')?.textContent).toBe('A');
		expect(fields[1].querySelector('.pinned-property-value.is-numeric')?.textContent).toBe('42');
		expect(fields[1].querySelector('.pinned-property-caption vscode-icon')?.getAttribute('title')).toBe('Pinned for you');
		expect(fields[2].classList.contains('is-description')).toBe(true);
		expect(container.querySelector('.resource-card-description')).toBeNull();
	});

	it('shows the pinned properties of a collapsed card in the order the document writes them, and no description unless it is pinned', () => {
		const cardBody = createTestCardBody([
			createProperty('rdfs:comment', [createLiteralView('A tree bearing apples')]),
			createProperty('ex:count', [{ term: RdfDataFactory.literal('42', RdfDataFactory.namedNode(XSD.integer)), editable: true }]),
			createProperty('ex:p', [createIriView('ex:A', 'A')])
		]);
		const resource = createResourceListItem('Tree', { subject: cardBody.subject, description: 'A tree bearing apples', pins: [PINS[0], PINS[1]] });
		const { container } = renderWebview(
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {}, labelPredicates: [], descriptionPredicates: [RdfDataFactory.namedNode(RDFS.comment)] }}>
				<ResourceCard cardHeader={resource} dataService={createResourceDataServiceStub([cardBody])} expanded={false} onToggle={() => undefined} />
			</FormEditorContext.Provider>
		);
		const fields = Array.from(container.querySelectorAll<HTMLElement>('.pinned-property'));

		expect(fields.map(field => field.querySelector('.pinned-property-caption')?.textContent)).toEqual(['ex:count', 'ex:p']);
		expect(container.querySelector('.resource-card-description')).toBeNull();
	});

	it('names the items of a pinned list, its literals and the lists in it too', () => {
		const list = (items: TermData[]): TermData => ({ term: RdfDataFactory.blankNode(), editable: false, collection: { items } });
		const cardBody = createTestCardBody([
			createProperty('ex:p', [list([createIriView('ex:A', 'A'), createLiteralView('b'), list([createLiteralView('c')])])])
		]);
		const resource = createResourceListItem('Tree', { subject: cardBody.subject, pins: [PINS[0]] });
		const { container } = renderWebview(
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {}, labelPredicates: [], descriptionPredicates: [] }}>
				<ResourceCard cardHeader={resource} dataService={createResourceDataServiceStub([cardBody])} expanded={false} onToggle={() => undefined} />
			</FormEditorContext.Provider>
		);

		expect(container.querySelector('.pinned-property-value')?.textContent).toBe('(A, b, (c))');
	});

	it('leaves out of the fields the label the title of a collapsed card shows', () => {
		const { container } = renderCard({ pins: [{ predicate: RdfDataFactory.namedNode(RDFS.label), scope: 'workspace' }, ...PINS] });

		expect(Array.from(container.querySelectorAll('.pinned-property-caption')).map(caption => caption.textContent)).toEqual(['ex:p', 'ex:count', 'rdfs:comment']);
	});

	it('asks for nothing and shows no fields on a collapsed card without pins, not even its description', () => {
		const { container, dataService } = renderCard({ pins: undefined }, false, false);

		expect(dataService.requested).toEqual([]);
		expect(container.querySelector('.pinned-properties-list')).toBeNull();
		expect(container.querySelector('.resource-card-description')).toBeNull();
	});

	it('expands the card from a pinned field, with the pointer and the keyboard', async () => {
		const { container, onToggle, resource } = renderCard();
		const field = container.querySelector<HTMLElement>('.pinned-property')!;

		await userEvent.click(field);
		fireEvent.keyDown(field, { key: 'Enter' });

		expect(onToggle.mock.calls).toEqual([[resource.subject], [resource.subject]]);
	});

	it('offers to pin the properties of an expanded card but its type in the menu of their rows, marks the pinned ones, and pins and unpins them', async () => {
		const { onSetPin, resource } = renderCard({}, true);
		const row = screen.getByRole('group', { name: 'ex:p' });
		const button = within(row).getByRole('button', { name: /^ex:p: actions.*, pinned for everyone$/ });

		expect(row.querySelector('.row-pin-bar.is-workspace')?.getAttribute('title')).toBe('Pinned for everyone: shown when the card is collapsed');
		expect(screen.getByRole('group', { name: 'ex:count' }).querySelector('.row-pin-bar.is-user')?.getAttribute('title')).toBe('Pinned for you: shown when the card is collapsed');

		await chooseMenuItem(button, 'Pin for me');
		await chooseMenuItem(button, 'Unpin');

		expect(onSetPin.mock.calls).toEqual([
			[resource.subject, RdfDataFactory.namedNode(`${EX}p`), 'user'],
			[resource.subject, RdfDataFactory.namedNode(`${EX}p`), undefined]
		]);
	});

	it('changes the pin of a property with P on the handle of its row, from for you to for everyone and then to none', () => {
		const { onSetPin, resource } = renderCard({}, true);
		const handleOf = (name: string): HTMLElement => within(screen.getByRole('group', { name })).getByRole('button', { name: /: actions/ });

		fireEvent.keyDown(handleOf('ex:count'), { key: 'p' });
		fireEvent.keyDown(handleOf('ex:p'), { key: 'P' });

		expect(onSetPin.mock.calls).toEqual([
			[resource.subject, RdfDataFactory.namedNode(`${EX}count`), 'workspace'],
			[resource.subject, RdfDataFactory.namedNode(`${EX}p`), undefined]
		]);
	});

	it('shows the pins in the menu of a row first, the scope the property is pinned in as chosen', async () => {
		renderCard({}, true);

		await userEvent.click(within(screen.getByRole('group', { name: 'ex:count' })).getByRole('button', { name: /: actions/ }));

		const menu = document.querySelector<HTMLElement>('.form-menu')!;
		const pins = Array.from(menu.querySelector('.form-menu-group')!.querySelectorAll('.form-menu-item')).map(item => [item.textContent, item.getAttribute('aria-checked')]);

		expect(pins).toEqual([['Pin for meonly you', 'true'], ['Pin for everyoneshared', 'false'], ['Unpin', null]]);
	});

	it('offers no pin for a resource of no known type, and no menu for a row of a document that cannot be written then', () => {
		renderCard({ pins: undefined }, true);

		expect(within(screen.getByRole('group', { name: 'ex:p' })).queryByRole('button', { name: /: actions/ })).toBeNull();
	});

	it('pins the properties of a nested card for the blank node, and names the pinned ones in its collapsed header', async () => {
		const node = RdfDataFactory.blankNode('b1');
		const nodeStatements = {
			subject: node,
			predicates: [createProperty('ex:q', [createLiteralView('report date')]), createProperty('ex:r', [createLiteralView('other')])]
		};
		const nodeSummary = createResourceListItem('b1', { subject: node, pins: [{ predicate: RdfDataFactory.namedNode(`${EX}q`), scope: 'workspace' as const }] });
		const cardBody = createTestCardBody([createProperty('ex:p', [{ term: node, editable: false, nested: { term: node, propertyCount: 2 } }])]);
		const onSetPin = vi.fn();
		const resource = createResourceListItem('Tree', { subject: cardBody.subject, pins: [] });

		// The nested card has no label row, so a label predicate pins there as any other.
		renderWebview(
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {}, labelPredicates: [RdfDataFactory.namedNode(`${EX}q`)], pinScopes: ['user', 'workspace'], onSetPin }}>
				<ResourceCard cardHeader={resource} dataService={createResourceDataServiceStub([cardBody, nodeStatements], [nodeSummary])} expanded onToggle={() => undefined} />
			</FormEditorContext.Provider>
		);

		const box = document.querySelector<HTMLElement>('.resource-card.is-nested')!;
		const header = within(box).getByRole('group', { name: 'Type' });

		expect(header.querySelector('.nested-card-summary.is-pinned')?.textContent).toBe('ex:q report date');

		await userEvent.click(within(header).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:r' });

		await chooseMenuItem(row.querySelector<HTMLElement>('.row-handle')!, 'Pin for everyone');

		expect(within(box).getByRole('group', { name: 'ex:q' }).querySelector('.row-pin-bar.is-workspace')).not.toBeNull();
		expect(onSetPin).toHaveBeenCalledWith(node, RdfDataFactory.namedNode(`${EX}r`), 'workspace');
	});

	it('names the pinned properties of a collapsed nested card in the order of the document, not of the pins', () => {
		const node = RdfDataFactory.blankNode('b1');
		const nodeStatements = {
			subject: node,
			predicates: [createProperty('ex:q', [createLiteralView('report date')]), createProperty('ex:r', [createLiteralView('date')])]
		};
		const nodeSummary = createResourceListItem('b1', { subject: node, pins: [{ predicate: RdfDataFactory.namedNode(`${EX}r`), scope: 'user' as const }, { predicate: RdfDataFactory.namedNode(`${EX}q`), scope: 'workspace' as const }] });
		const cardBody = createTestCardBody([createProperty('ex:p', [{ term: node, editable: false, nested: { term: node, propertyCount: 2 } }])]);
		const resource = createResourceListItem('Tree', { subject: cardBody.subject, pins: [] });

		renderWebview(
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}>
				<ResourceCard cardHeader={resource} dataService={createResourceDataServiceStub([cardBody, nodeStatements], [nodeSummary])} expanded onToggle={() => undefined} />
			</FormEditorContext.Provider>
		);

		const labels = Array.from(document.querySelectorAll('.nested-card-pinned-label'), label => label.textContent);

		expect(labels).toEqual(['ex:q', 'ex:r']);
	});
});
