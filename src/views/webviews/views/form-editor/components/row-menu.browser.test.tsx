import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render, within } from '@testing-library/react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { EXAMPLE_NAMESPACE, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { PinnedProperty } from '../form-editor-model';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

/**
 * Render an expanded card whose blank node has several rows, each with a pin.
 * @param pins The pins of the blank node.
 * @param edited Whether the form edits the document, so the rows have grips, or only reads it.
 * @param valueCount How many values each row has, each on a line of its own.
 */
function renderCard(pins: PinnedProperty[] = [], edited = false, valueCount = 1) {
	const node = RdfDataFactory.blankNode('b1');
	const nodeStatements = withAnchors({
		subject: node,
		predicates: ['ex:q', 'ex:r', 'ex:s'].map(predicate => createProperty(predicate, Array.from({ length: valueCount }, (_, index) => createLiteralView(`value ${index + 1} of ${predicate}`))))
	});
	const nodeSummary = createResourceListItem('b1', { subject: node, pins });
	const cardBody = withAnchors(createTestCardBody([createProperty('ex:p', [{ term: node, editable: edited, nested: { term: node, propertyCount: 3 } }])]));
	const listItem = createResourceListItem('Tree', { subject: cardBody.subject, pins: [] });

	render(
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible', '--form-context-bar-height': '0px', '--form-toolbar-height': '0px' } as React.CSSProperties}>
			<FormEditorContext.Provider value={{ readOnly: !edited, editing: edited ? new EditingController(createEditingHostStub()) : undefined, namespaces: [], languageTags: {}, labelPredicates: [], pinScopes: ['user', 'workspace'], onSetPin: vi.fn() }}>
				<div className="form-block is-resource" style={{ width: 1000 }}>
					<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody, nodeStatements], [nodeSummary])} expanded onToggle={() => undefined} />
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	return document.querySelector<HTMLElement>('.resource-card.is-nested')!;
}

describe('RowMenu, in a browser', () => {
	it('opens its menu over the rows after it in a nested card, with only the choices the pin can switch to', async () => {
		const box = renderCard();

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });

		await userEvent.hover(row);
		// The button shows after the pointer dwells on the row a moment.
		await expect.poll(() => within(row).queryByRole('button', { name: 'More actions for ex:q' })).not.toBeNull();
		await userEvent.click(within(row).getByRole('button', { name: 'More actions for ex:q' }));

		await expect.poll(() => document.querySelector('.form-menu')).not.toBeNull();

		const menu = document.querySelector<HTMLElement>('.form-menu')!;
		const items = within(menu).getAllByRole('menuitem');
		const labels = items.filter(item => !(item as HTMLButtonElement).disabled).map(item => item.querySelector('.form-menu-label')?.textContent);
		const rect = items[items.length - 1].getBoundingClientRect();
		const top = document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 2);

		// The document only reads: what changes it is dimmed, and the pin switches.
		expect(labels).toEqual(['Pin for me', 'Pin for everyone']);
		expect(top === menu || menu.contains(top)).toBe(true);
	});

	it('shows the pin of a pinned property at the start of its row, before the predicate, also while the pointer is in a row that only reads', async () => {
		const box = renderCard([{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}q`), scope: 'workspace' }]);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const pin = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-pin')!;
		const button = row.querySelector<HTMLElement>('.row-menu > .icon-button')!;

		expect(getComputedStyle(pin).visibility).toBe('visible');
		expect(pin.getBoundingClientRect().right).toBeLessThanOrEqual(row.querySelector('.statement-predicate')!.getBoundingClientRect().left);

		await userEvent.hover(row);

		// The ⋮ button shows at the end after the pointer dwells on the row a moment; a row without a grip keeps its pin.
		await expect.poll(() => getComputedStyle(button).visibility).toBe('visible');
		expect(getComputedStyle(pin).visibility).toBe('visible');
	});

	it('gives the place of the pin to the grip of an edited row while the pointer is in the row', async () => {
		const box = renderCard([{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}q`), scope: 'user' }], true);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const pin = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-pin')!;
		const grip = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-grip')!;
		const centreOf = (element: Element): number => Math.round(element.getBoundingClientRect().left + element.getBoundingClientRect().width / 2);
		const middleOf = (element: Element): number => Math.round(element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2);

		expect(getComputedStyle(pin).visibility).toBe('visible');
		expect(getComputedStyle(grip).visibility).toBe('hidden');
		expect(centreOf(pin)).toBe(centreOf(grip));
		expect(middleOf(pin)).toBe(middleOf(grip));

		await userEvent.hover(row);

		// Both change places after the pointer dwells on the row a moment.
		await expect.poll(() => getComputedStyle(grip).visibility).toBe('visible');
		expect(getComputedStyle(pin).visibility).toBe('hidden');
	});

	it('keeps the pin and the grip on the first line of a row of several lines', async () => {
		const box = renderCard([{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}q`), scope: 'user' }], true, 3);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const pin = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-pin')!;
		const grip = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-grip')!;
		const firstValue = row.querySelector<HTMLElement>('.literal-field')!.getBoundingClientRect();

		expect(row.getBoundingClientRect().height).toBeGreaterThan(firstValue.height * 2);
		expect(Math.round(pin.getBoundingClientRect().top)).toBe(Math.round(grip.getBoundingClientRect().top));
		expect(Math.abs(pin.getBoundingClientRect().top - firstValue.top)).toBeLessThanOrEqual(1);
	});

	it('keeps the chevron and the ⋮ of the card as far from its sides as from its top, with the ⋮ of a row under the ⋮ of the card', async () => {
		renderCard();

		const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
		const bounds = card.getBoundingClientRect();
		const chevron = within(card).getAllByRole('button', { name: 'Collapse' })[0].getBoundingClientRect();
		const cardMenu = card.querySelector('.resource-card-menu .icon-button')!.getBoundingClientRect();
		const rowMenu = card.querySelector(':scope > .resource-card-body .statement-line .row-menu')!.getBoundingClientRect();
		const centreOf = (rect: DOMRect): number => Math.round(rect.left + rect.width / 2);

		expect(Math.round(chevron.left - bounds.left - card.clientLeft)).toBe(Math.round(chevron.top - bounds.top - card.clientTop));
		expect(Math.round(bounds.right - card.clientLeft - cardMenu.right)).toBe(Math.round(chevron.left - bounds.left - card.clientLeft));
		expect(centreOf(rowMenu)).toBe(centreOf(cardMenu));
	});
});
