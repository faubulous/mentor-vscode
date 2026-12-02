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

		// A row shows no ⋮ button: a right-click on it opens its menu.
		await userEvent.click(row.querySelector<HTMLElement>('.row-gutter.is-start')!, { button: 'right' });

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

	it('shows the pin of a pinned property at the start of its row, before the predicate, also while the pointer is in a row that only reads, which shows no ⋮ button', async () => {
		const box = renderCard([{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}q`), scope: 'workspace' }]);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const pin = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-pin')!;
		const button = row.querySelector<HTMLElement>('.row-menu > .icon-button')!;

		expect(getComputedStyle(pin).visibility).toBe('visible');
		expect(pin.getBoundingClientRect().right).toBeLessThanOrEqual(row.querySelector('.statement-predicate')!.getBoundingClientRect().left);

		await userEvent.hover(row);
		await new Promise(resolve => setTimeout(resolve, 200));

		// A row without a grip keeps its pin, and a row never shows its ⋮ button.
		expect(getComputedStyle(button).visibility).toBe('hidden');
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

	it('keeps the pin on the first line of a row of several lines, and its grip in the middle of the row', async () => {
		const box = renderCard([{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}q`), scope: 'user' }], true, 3);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const pin = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-pin')!;
		const grip = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-grip')!;
		const firstValue = row.querySelector<HTMLElement>('.literal-field')!.getBoundingClientRect();

		expect(row.getBoundingClientRect().height).toBeGreaterThan(firstValue.height * 2);
		const rowBox = row.getBoundingClientRect();
		const gripBox = grip.getBoundingClientRect();

		expect(Math.abs(pin.getBoundingClientRect().top - firstValue.top)).toBeLessThanOrEqual(1);
		expect(Math.abs(gripBox.top + gripBox.height / 2 - (rowBox.top + (rowBox.height - 1) / 2))).toBeLessThanOrEqual(0.5);
		// The grip fills the gutter from the top of the row down to its line.
		expect(Math.round(gripBox.top)).toBe(Math.round(rowBox.top));
		expect(Math.round(gripBox.bottom)).toBe(Math.round(rowBox.bottom - 1));
	});

	it('fills a row of several lines with its predicate field, which ends on the line of the row, and draws the line solid and brighter while the pointer is on the grip', async () => {
		const box = renderCard([{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}q`), scope: 'user' }], true, 3);

		box.style.setProperty('--form-row-border-highlight', 'rgb(1, 2, 3)');
		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const cells = row.querySelector<HTMLElement>('.statement-cells')!;
		const predicate = row.querySelector<HTMLElement>('.statement-predicate vscode-textfield')!;
		const grip = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-grip')!;

		expect(Math.round(predicate.getBoundingClientRect().bottom)).toBe(Math.round(cells.getBoundingClientRect().bottom));
		expect(getComputedStyle(row, '::after').borderBottomColor).not.toBe('rgb(1, 2, 3)');

		await userEvent.hover(row);
		await expect.poll(() => getComputedStyle(grip).visibility).toBe('visible');
		await userEvent.hover(grip);

		expect(getComputedStyle(row, '::after').borderBottomColor).toBe('rgb(1, 2, 3)');
		expect(getComputedStyle(row, '::after').borderBottomStyle).toBe('solid');
	});

	it('starts the rows of an expanded card where its title bar ends', async () => {
		renderCard();

		const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
		const titleBar = card.querySelector<HTMLElement>(':scope > .resource-card-title-bar')!;
		const firstRow = card.querySelector<HTMLElement>(':scope > .resource-card-body .statement-line')!;

		expect(Math.round(firstRow.getBoundingClientRect().top)).toBe(Math.round(titleBar.getBoundingClientRect().bottom));
	});

	it('keeps the chevron and the ⋮ of the card as far from its sides as from its top, and keeps no room for the menu of a row, which opens at its right end', async () => {
		renderCard();

		const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
		const bounds = card.getBoundingClientRect();
		const chevron = within(card).getAllByRole('button', { name: 'Collapse' })[0].getBoundingClientRect();
		const cardMenu = card.querySelector('.resource-card-menu .icon-button')!.getBoundingClientRect();
		const row = card.querySelector<HTMLElement>(':scope > .resource-card-body .statement-line:not(.is-types-row)')!;
		const rowMenu = row.querySelector('.row-menu')!.getBoundingClientRect();

		expect(Math.round(chevron.left - bounds.left - card.clientLeft)).toBe(Math.round(chevron.top - bounds.top - card.clientTop));
		expect(Math.round(bounds.right - card.clientLeft - cardMenu.right)).toBe(Math.round(chevron.left - bounds.left - card.clientLeft));
		expect(rowMenu.width).toBe(0);
		expect(Math.round(rowMenu.right)).toBe(Math.round(row.getBoundingClientRect().right));
	});
});
