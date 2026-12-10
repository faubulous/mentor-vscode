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
 * Render an expanded card whose blank node has several rows, some of them pinned.
 * @param pins The pins of the blank node.
 * @param edited Whether the form edits the document, so the rows can be moved and removed, or only reads it.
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
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible', '--form-context-bar-height': '0px' } as React.CSSProperties}>
			<FormEditorContext.Provider value={{ readOnly: !edited, editing: edited ? new EditingController(createEditingHostStub()) : undefined, namespaces: [], languageTags: {}, labelPredicates: [], pinScopes: ['user', 'workspace'], onSetPin: vi.fn() }}>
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
	it('opens its menu under the handle on a right-click on a row, over the rows after it in a nested card, with the pins first', async () => {
		const box = renderCard();

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const handle = row.querySelector<HTMLElement>('.row-handle')!;

		await userEvent.click(row.querySelector<HTMLElement>('.row-gutter.is-start')!, { button: 'right' });

		await expect.poll(() => document.querySelector('.form-menu')).not.toBeNull();

		const menu = document.querySelector<HTMLElement>('.form-menu')!;
		const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('.form-menu-item'));
		const labels = items.filter(item => !item.disabled).map(item => item.querySelector('.form-menu-label')?.textContent);
		const rect = items[items.length - 1].getBoundingClientRect();
		const top = document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 2);
		const icon = handle.querySelector('vscode-icon')!.getBoundingClientRect();
		const menuBox = menu.getBoundingClientRect();

		// The document only reads: what changes it is dimmed, and the pin switches.
		expect(labels).toEqual(['Pin for me', 'Pin for everyone']);
		expect(top === menu || menu.contains(top)).toBe(true);
		// The menu hangs under the line of the handle, from the start of its gutter.
		expect(Math.round(menuBox.left)).toBe(Math.round(handle.getBoundingClientRect().left));
		expect(menuBox.top).toBeGreaterThan(icon.bottom);
		expect(menuBox.top - icon.bottom).toBeLessThanOrEqual(8);
	});

	it('marks a pinned property with a bar on the inner edge of its card along the whole row, which joins the bar of the next pinned row', async () => {
		const box = renderCard([
			{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}q`), scope: 'workspace' },
			{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}r`), scope: 'user' }
		]);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const rowOf = (name: string): HTMLElement => within(box).getByRole('group', { name });
		const barOf = (name: string): HTMLElement => rowOf(name).querySelector<HTMLElement>('.row-pin-bar')!;
		const shared = barOf('ex:q').getBoundingClientRect();
		const own = barOf('ex:r').getBoundingClientRect();
		const inner = box.getBoundingClientRect().left + box.clientLeft;

		expect(rowOf('ex:s').querySelector('.row-pin-bar')).toBeNull();
		expect(Math.round(shared.left)).toBe(Math.round(inner));
		expect(Math.round(shared.top)).toBe(Math.round(rowOf('ex:q').getBoundingClientRect().top));
		expect(Math.round(shared.bottom)).toBe(Math.round(own.top));
		expect(getComputedStyle(barOf('ex:q'), '::before').width).toBe('2px');
		expect(getComputedStyle(barOf('ex:q'), '::before').backgroundImage).toBe('none');
		expect(getComputedStyle(barOf('ex:r'), '::before').backgroundImage).toMatch(/^repeating-linear-gradient/);
		expect(barOf('ex:q').title).toBe('Pinned for everyone: shown when the card is collapsed');
	});

	it('opens the menu of a row under its handle with a click on its pin bar, which leaves the focus where it was', async () => {
		const box = renderCard([{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}q`), scope: 'workspace' }], true);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const field = within(row).getByLabelText('Value 1');

		await userEvent.click(field);
		await userEvent.click(row.querySelector<HTMLElement>('.row-pin-bar')!);

		await expect.poll(() => document.querySelector('.form-menu')?.getAttribute('aria-label')).toBe('Actions for ex:q');

		const checked = document.querySelector('.form-menu-item.is-checked')!;

		expect(checked.textContent).toMatch(/^Pin for everyone/);
		expect(getComputedStyle(checked.querySelector('.form-menu-label')!).color).not.toBe(getComputedStyle(document.querySelector('.form-menu-item:not(.is-checked) .form-menu-label')!).color);

		await userEvent.keyboard('{Escape}');

		expect(document.activeElement?.closest('.literal-field')).toBe(field.closest('.literal-field'));
	});

	it('fades in the handle and the × of a row while the pointer is in the row, and keeps its pin bar', async () => {
		const box = renderCard([{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}q`), scope: 'user' }], true);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const handle = row.querySelector<HTMLElement>('.row-gutter.is-start > .row-handle')!;
		const remove = row.querySelector<HTMLElement>('.row-gutter.is-end > .row-remove')!;
		const bar = row.querySelector<HTMLElement>('.row-pin-bar')!;

		expect(getComputedStyle(handle).visibility).toBe('hidden');
		expect(getComputedStyle(remove).visibility).toBe('hidden');

		await userEvent.hover(row);

		// Both show after the pointer dwells on the row a moment.
		await expect.poll(() => getComputedStyle(handle).opacity).toBe('1');
		await expect.poll(() => getComputedStyle(remove).opacity).toBe('1');
		expect(getComputedStyle(bar).visibility).toBe('visible');
		expect(handle.getAttribute('aria-label')).toBe('ex:q: actions. Drag or arrow up and down to move, Delete to remove, P to change the pin, pinned for you');
	});

	it('puts the icons of the handle and the × of a row of several lines on its first line, the handle filling the gutter', async () => {
		const box = renderCard([], true, 3);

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

	it('fills a row of several lines with its predicate field, which ends on the line of the row, and draws the line solid and brighter and the grip in the colour of the text while the pointer is on the grip', async () => {
		const box = renderCard([{ predicate: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}q`), scope: 'user' }], true, 3);

		box.style.setProperty('--form-row-border-highlight', 'rgb(1, 2, 3)');
		box.style.setProperty('--vscode-foreground', 'rgb(4, 5, 6)');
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
		expect(getComputedStyle(grip).color).toBe('rgb(4, 5, 6)');
	});

	it('starts the rows of an expanded card where its title bar ends', async () => {
		renderCard();

		const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
		const titleBar = card.querySelector<HTMLElement>(':scope > .resource-card-title-bar')!;
		const firstRow = card.querySelector<HTMLElement>(':scope > .resource-card-body .statement-line')!;

		expect(Math.round(firstRow.getBoundingClientRect().top)).toBe(Math.round(titleBar.getBoundingClientRect().bottom));
	});

	it('keeps the chevron and the ⋮ of the card as far from its sides as from its top, and the × of a row in a gutter at its end as wide as that of its handle', async () => {
		renderCard([], true);

		const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
		const bounds = card.getBoundingClientRect();
		const chevron = within(card).getAllByRole('button', { name: 'Collapse' })[0].getBoundingClientRect();
		const cardMenu = card.querySelector('.resource-card-menu .icon-button')!.getBoundingClientRect();
		const row = card.querySelector<HTMLElement>(':scope > .resource-card-body .statement-line:not(.is-types-row)')!;
		const rowBox = row.getBoundingClientRect();
		const startGutter = row.querySelector(':scope > .row-gutter.is-start')!.getBoundingClientRect();
		const endGutter = row.querySelector(':scope > .row-gutter.is-end')!.getBoundingClientRect();
		const cells = row.querySelector(':scope > .statement-cells')!.getBoundingClientRect();

		expect(Math.round(chevron.left - bounds.left - card.clientLeft)).toBe(Math.round(chevron.top - bounds.top - card.clientTop));
		expect(Math.round(bounds.right - card.clientLeft - cardMenu.right)).toBe(Math.round(chevron.left - bounds.left - card.clientLeft));
		expect(endGutter.width).toBe(startGutter.width);
		expect(Math.round(endGutter.right)).toBe(Math.round(rowBox.right));
		expect(Math.round(endGutter.left - cells.right)).toBe(Math.round(cells.left - startGutter.right));
		expect(row.querySelector(':scope > .row-gutter.is-end > .row-remove')).not.toBeNull();
	});
});
