import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render, within } from '@testing-library/react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

/**
 * Render an expanded card whose blank node has several rows.
 * @param edited Whether the form edits the document, so the rows can be moved and removed, or only reads it.
 * @param valueCount How many values each row has, each on a line of its own.
 */
function renderCard(edited = false, valueCount = 1) {
	const node = RdfDataFactory.blankNode('b1');
	const nodeStatements = withAnchors({
		subject: node,
		predicates: ['ex:q', 'ex:r', 'ex:s'].map(predicate => createProperty(predicate, Array.from({ length: valueCount }, (_, index) => createLiteralView(`value ${index + 1} of ${predicate}`))))
	});
	const nodeSummary = createResourceListItem('b1', { subject: node });
	const cardBody = withAnchors(createTestCardBody([createProperty('ex:p', [{ term: node, editable: edited, nested: { term: node, propertyCount: 3 } }])]));
	const listItem = createResourceListItem('Tree', { subject: cardBody.subject });

	render(
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible', '--form-context-bar-height': '0px' } as React.CSSProperties}>
			<FormEditorContext.Provider value={{ readOnly: !edited, editing: edited ? new EditingController(createEditingHostStub()) : undefined, namespaces: [], languageTags: {}, labelPredicates: [] }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 1000 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody, nodeStatements], [nodeSummary])} expanded onToggle={() => undefined} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	return document.querySelector<HTMLElement>('.resource-card.is-nested')!;
}

describe('RowMenu, in a browser', () => {
	it('opens its menu under the handle on a right-click on a row, over the rows after it in a nested card', async () => {
		const box = renderCard(true);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const handle = row.querySelector<HTMLElement>('.row-handle')!;

		await userEvent.click(row.querySelector<HTMLElement>('.row-gutter.is-start')!, { button: 'right' });

		await expect.poll(() => document.querySelector('.form-menu')).not.toBeNull();

		const menu = document.querySelector<HTMLElement>('.form-menu')!;
		const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('.form-menu-item'));
		const rect = items[items.length - 1].getBoundingClientRect();
		const top = document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 2);
		const icon = handle.querySelector('vscode-icon')!.getBoundingClientRect();
		const menuBox = menu.getBoundingClientRect();

		expect(menu.getAttribute('aria-label')).toBe('Actions for ex:q');
		expect(top === menu || menu.contains(top)).toBe(true);
		// The menu hangs under the line of the handle, from the start of its gutter.
		expect(Math.round(menuBox.left)).toBe(Math.round(handle.getBoundingClientRect().left));
		expect(menuBox.top).toBeGreaterThan(icon.bottom);
		expect(menuBox.top - icon.bottom).toBeLessThanOrEqual(8);
	});

	it('fades in the handle and the × of a row while the pointer is in the row', async () => {
		const box = renderCard(true);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const handle = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-handle')!;
		const remove = row.querySelector<HTMLElement>('.row-gutter.is-end > .row-remove')!;

		expect(getComputedStyle(handle).visibility).toBe('hidden');
		expect(getComputedStyle(remove).visibility).toBe('hidden');

		await userEvent.hover(row);

		// Both show after the pointer dwells on the row a moment.
		await expect.poll(() => getComputedStyle(handle).opacity).toBe('1');
		await expect.poll(() => getComputedStyle(remove).opacity).toBe('1');
		expect(handle.getAttribute('aria-label')).toBe('ex:q: actions. Drag or arrow up and down to move, Delete to remove');
	});

	it('puts the icons of the handle and the × of a row of several lines on its first line, the handle filling the gutter', async () => {
		const box = renderCard(true, 3);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const handle = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-handle')!;
		const remove = row.querySelector<HTMLElement>('.row-gutter.is-end > .row-remove')!;
		const firstValue = row.querySelector<HTMLElement>('.literal-field')!.getBoundingClientRect();
		const middleOf = (bounds: DOMRect): number => bounds.top + bounds.height / 2;
		const rowBox = row.getBoundingClientRect();
		const handleBox = handle.getBoundingClientRect();

		expect(rowBox.height).toBeGreaterThan(firstValue.height * 2);
		expect(Math.abs(middleOf(handle.querySelector('vscode-icon')!.getBoundingClientRect()) - middleOf(firstValue))).toBeLessThanOrEqual(1);
		expect(Math.abs(middleOf(remove.getBoundingClientRect()) - middleOf(firstValue))).toBeLessThanOrEqual(1);
		expect(Math.round(handleBox.top)).toBe(Math.round(rowBox.top));
		expect(Math.round(handleBox.bottom)).toBe(Math.round(rowBox.bottom - 1));
	});

	it('keeps the predicate field of a row of several lines on the first line of the row, one line box high, and draws the line solid and brighter and the grip in the colour of the text while the pointer is on the grip', async () => {
		const box = renderCard(true, 3);

		box.style.setProperty('--form-row-border-highlight', 'rgb(1, 2, 3)');
		box.style.setProperty('--vscode-foreground', 'rgb(4, 5, 6)');
		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const cells = row.querySelector<HTMLElement>('.statement-cells')!;
		const predicate = row.querySelector<HTMLElement>('.statement-predicate vscode-textfield')!;
		const grip = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-grip')!;

		const firstField = row.querySelector<HTMLElement>('.literal-field-box')!.getBoundingClientRect();

		expect(Math.round(predicate.getBoundingClientRect().top)).toBe(Math.round(firstField.top));
		expect(predicate.getBoundingClientRect().height).toBeCloseTo(parseFloat(getComputedStyle(row).getPropertyValue('--line-box')), 0);
		expect(predicate.getBoundingClientRect().bottom).toBeLessThan(cells.getBoundingClientRect().bottom);
		expect(getComputedStyle(row, '::after').borderBottomColor).not.toBe('rgb(1, 2, 3)');

		await userEvent.hover(row);
		await expect.poll(() => getComputedStyle(grip).visibility).toBe('visible');
		await userEvent.hover(grip);

		expect(getComputedStyle(row, '::after').borderBottomColor).toBe('rgb(1, 2, 3)');
		expect(getComputedStyle(row, '::after').borderBottomStyle).toBe('solid');
		expect(getComputedStyle(grip).color).toBe('rgb(4, 5, 6)');
	});

	it('starts the rows of an expanded card where its title bar ends', async () => {
		renderCard();

		const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
		const titleBar = card.querySelector<HTMLElement>(':scope > .resource-card-title-bar')!;
		const firstRow = card.querySelector<HTMLElement>(':scope > .resource-card-body .statement-line')!;

		expect(Math.round(firstRow.getBoundingClientRect().top)).toBe(Math.round(titleBar.getBoundingClientRect().bottom));
	});

	it('keeps the chevron and the ⋮ of the card in from its sides, the handle of a row under the chevron and its × right after its cells, in gutters as wide', async () => {
		renderCard(true);

		const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
		const bounds = card.getBoundingClientRect();
		const chevron = within(card).getAllByRole('button', { name: 'Collapse' })[0].getBoundingClientRect();
		const cardMenu = card.querySelector('.resource-card-menu .icon-button')!.getBoundingClientRect();
		const row = card.querySelector<HTMLElement>(':scope > .resource-card-body .statement-line:not(.is-types-row)')!;
		const rowBox = row.getBoundingClientRect();
		const startGutter = row.querySelector(':scope > .row-gutter.is-start')!.getBoundingClientRect();
		const endGutter = row.querySelector(':scope > .row-gutter.is-end')!.getBoundingClientRect();
		const cells = row.querySelector(':scope > .statement-cells')!.getBoundingClientRect();

		expect(Math.round(chevron.left - bounds.left)).toBe(12);
		expect(Math.round(bounds.right - cardMenu.right)).toBe(6);
		expect(Math.round(startGutter.left)).toBe(Math.round(chevron.left));
		expect(endGutter.width).toBe(startGutter.width);
		expect(Math.round(startGutter.right)).toBe(Math.round(rowBox.left));
		expect(Math.round(endGutter.left)).toBe(Math.round(cells.right));
		expect(Math.round(rowBox.right - endGutter.right)).toBe(8);
		expect(row.querySelector(':scope > .row-gutter.is-end > .row-remove')).not.toBeNull();
	});
});
