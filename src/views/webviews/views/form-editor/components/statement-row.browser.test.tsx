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

describe('The predicate label and the gutters of a row, in a browser', () => {
	it('opens its menu at the pointer on a right-click on a row, over the rows after it in a nested card', async () => {
		const box = renderCard(true);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		// The gap between the predicate and the values is the row's own; the gutter before it is the nested card's.
		const cells = row.querySelector<HTMLElement>(':scope > .statement-cells')!;
		const gap = row.querySelector<HTMLElement>('.statement-predicate')!.getBoundingClientRect().right + 2 - cells.getBoundingClientRect().left;

		await userEvent.click(cells, { button: 'right', position: { x: gap, y: 2 } });

		await expect.poll(() => document.querySelector('.form-menu')).not.toBeNull();

		const menu = document.querySelector<HTMLElement>('.form-menu')!;
		const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('.form-menu-item'));
		const rect = items[items.length - 1].getBoundingClientRect();
		const top = document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 2);
		const menuBox = menu.getBoundingClientRect();

		expect(menu.getAttribute('aria-label')).toBe('Actions for ex:q');
		expect(top === menu || menu.contains(top)).toBe(true);
		expect(Math.abs(menuBox.left - cells.getBoundingClientRect().left - gap)).toBeLessThanOrEqual(1);
		expect(Math.abs(menuBox.top - cells.getBoundingClientRect().top - 2)).toBeLessThanOrEqual(1);
	});

	it('shows the grab cursor on the predicate label of a row that can be moved, and the text cursor while the label is edited', async () => {
		const box = renderCard(true);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const label = row.querySelector<HTMLElement>('.statement-predicate')!;
		const field = label.querySelector<HTMLElement>('.input-field')!;

		expect(label.getAttribute('draggable')).toBe('true');
		expect(getComputedStyle(label).cursor).toBe('grab');
		expect(getComputedStyle(field).pointerEvents).toBe('none');

		await userEvent.click(label);

		await expect.poll(() => label.getAttribute('draggable')).toBe('false');
		expect(label.contains(document.activeElement)).toBe(true);
		expect(getComputedStyle(label).cursor).not.toBe('grab');
		expect(getComputedStyle(field).pointerEvents).not.toBe('none');
	});

	it('puts the caret where the predicate label was clicked', async () => {
		const box = renderCard(true);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const label = row.querySelector<HTMLElement>('.statement-predicate')!;
		const input = (label.querySelector('.input-field') as HTMLElement & { wrappedElement: HTMLInputElement }).wrappedElement;
		const inputBox = input.getBoundingClientRect();
		const style = getComputedStyle(input);
		const context = document.createElement('canvas').getContext('2d')!;

		context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;

		// The click falls between the colon and the local name of ex:q.
		const x = inputBox.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth) + context.measureText('ex:').width;

		await userEvent.click(label, { position: { x: x - label.getBoundingClientRect().left, y: inputBox.top + inputBox.height / 2 - label.getBoundingClientRect().top } });

		await expect.poll(() => input.selectionStart).toBe(3);
		expect(input.selectionEnd).toBe(3);
	});

	it('keeps the predicate field of a row of several lines on the first line of the row, one line box high', async () => {
		const box = renderCard(true, 3);

		await userEvent.click(within(box).getByRole('button', { name: 'Expand' }));

		const row = within(box).getByRole('group', { name: 'ex:q' });
		const cells = row.querySelector<HTMLElement>('.statement-cells')!;
		const predicate = row.querySelector<HTMLElement>('.statement-predicate vscode-textfield')!;
		const firstField = row.querySelector<HTMLElement>('.literal-field-box')!.getBoundingClientRect();

		expect(Math.round(predicate.getBoundingClientRect().top)).toBe(Math.round(firstField.top));
		expect(predicate.getBoundingClientRect().height).toBeCloseTo(parseFloat(getComputedStyle(row).getPropertyValue('--line-box')), 0);
		expect(predicate.getBoundingClientRect().bottom).toBeLessThan(cells.getBoundingClientRect().bottom);
	});

	it('starts the rows of an expanded card where its title bar ends', async () => {
		renderCard();

		const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
		const titleBar = card.querySelector<HTMLElement>(':scope > .resource-card-title-bar')!;
		const firstRow = card.querySelector<HTMLElement>(':scope > .resource-card-body .statement-line')!;

		expect(Math.round(firstRow.getBoundingClientRect().top)).toBe(Math.round(titleBar.getBoundingClientRect().bottom));
	});

	it('keeps the chevron and the ⋮ of the card in from its sides, the gutter of a row under the chevron, and the cells of a row up to its reach before the end of the row', async () => {
		renderCard(true);

		const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
		const bounds = card.getBoundingClientRect();
		const chevron = within(card).getAllByRole('button', { name: 'Collapse' })[0].getBoundingClientRect();
		const cardMenu = card.querySelector('.resource-card-menu .icon-button')!.getBoundingClientRect();
		const row = card.querySelector<HTMLElement>(':scope > .resource-card-body .statement-line:not(.is-types-row)')!;
		const rowBox = row.getBoundingClientRect();
		const startGutter = row.querySelector(':scope > .row-gutter.is-start')!.getBoundingClientRect();
		const cells = row.querySelector(':scope > .statement-cells')!.getBoundingClientRect();
		const reach = parseFloat(getComputedStyle(row).getPropertyValue('--row-reach'));

		expect(Math.round(chevron.left - bounds.left)).toBe(8);
		expect(Math.round(bounds.right - cardMenu.right)).toBe(8);
		expect(Math.round(startGutter.left)).toBe(Math.round(chevron.left));
		// The icon of the type and the gap after it stand between the gutter and the text edge, the row reaching into them.
		expect(Math.round(rowBox.left - startGutter.right)).toBe(16 + 2 - Math.round(reach));
		expect(Math.round(rowBox.right - cells.right)).toBe(Math.round(reach));
		expect(row.querySelector(':scope > .row-gutter.is-end')).toBeNull();
	});
});
