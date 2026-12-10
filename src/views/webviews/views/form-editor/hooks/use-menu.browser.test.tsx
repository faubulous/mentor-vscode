import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { act, fireEvent, render, within } from '@testing-library/react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { TEST_NAMESPACES, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { coverPage, runCommand } from '@src/utilities/mocks/webview-test-utils';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from '../components/resource-card';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));


/**
 * Render an expanded, edited card with a label and a blank node, whose nested card is expanded and
 * has rows of its own.
 * @returns The card and its nested card.
 */
async function renderCard(): Promise<{ card: HTMLElement; nested: HTMLElement }> {
	const node = RdfDataFactory.blankNode('b1');
	const nodeCardBody = withAnchors({ subject: node, predicates: ['rdfs:label', 'rdfs:comment', 'rdfs:seeAlso'].map(predicate => createProperty(predicate, [createLiteralView(`value of ${predicate}`)])) });
	const nodeSummary = createResourceListItem('b1', { subject: node, pins: [] });
	const cardBody = withAnchors(createTestCardBody([
		createProperty('rdfs:label', [createLiteralView('Tree')]),
		createProperty('rdfs:comment', [{ term: node, editable: true, nested: { term: node, propertyCount: 3 } }])
	]));
	const listItem = createResourceListItem('Tree', { subject: cardBody.subject, pins: [] });
	const editing = new EditingController(createEditingHostStub());

	render(
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible', '--form-context-bar-height': '0px' } as React.CSSProperties}>
			<FormEditorContext.Provider value={{ readOnly: false, editing, namespaces: NAMESPACES, languageTags: {}, resources: [], onRemoveResource: () => undefined }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 1000 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody, nodeCardBody], [nodeSummary])} expanded onToggle={() => undefined} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
	const nested = card.querySelector<HTMLElement>('.resource-card.is-nested')!;

	await userEvent.click(within(nested).getByRole('button', { name: 'Expand' }));
	await expect.poll(() => nested.querySelectorAll('.statement-line:not(.is-card-header)').length).toBe(3);

	return { card, nested };
}

/**
 * Click an element, found by an id of its own, as the text a locator would go by changes with the
 * menus that open.
 * @param target The element.
 * @param options The button and the point within the element.
 */
async function clickOn(target: HTMLElement, options: { button?: 'left' | 'right'; position?: { x: number; y: number } } = {}): Promise<void> {
	target.dataset.testid = 'click-target';

	try {
		await page.getByTestId('click-target').click(options);
	} finally {
		delete target.dataset.testid;
	}
}

/**
 * The menus that are open.
 * @returns The menus.
 */
function openMenus(): HTMLElement[] {
	return Array.from(document.querySelectorAll<HTMLElement>('.form-menu'));
}

/**
 * The names of the menus that are open.
 * @returns The names.
 */
function openMenuNames(): (string | null)[] {
	return openMenus().map(menu => menu.getAttribute('aria-label'));
}

/**
 * The name of the item of a menu that has the focus.
 * @returns The name, or `undefined` where no item has it.
 */
function focusedItem(): string | undefined {
	return document.activeElement?.closest('.form-menu-item')?.querySelector('.form-menu-label')?.textContent ?? undefined;
}

/**
 * Right-click an element at a point within it, after closing every menu, and tell where the
 * pointer was, as the right-click reports it, and where the visible box of the menu that opened is
 * once the page has settled.
 * @param target The element to right-click.
 * @param x The horizontal offset of the point in the element.
 * @param y The vertical offset of the point in the element.
 * @returns The point in the viewport and the box of the open menu.
 */
async function rightClick(target: HTMLElement, x: number, y: number): Promise<{ pointer: { x: number; y: number }; menu: DOMRect }> {
	for (const menu of openMenus()) {
		await act(async () => fireEvent.keyDown(menu, { key: 'Escape' }));
	}

	let pointer = { x: Number.NaN, y: Number.NaN };
	const record = (event: MouseEvent) => {
		pointer = { x: event.clientX, y: event.clientY };
	};

	document.addEventListener('contextmenu', record, { capture: true });

	try {
		await clickOn(target, { button: 'right', position: { x, y } });
	} finally {
		document.removeEventListener('contextmenu', record, { capture: true });
	}

	await expect.poll(() => openMenus().length).toBe(1);
	await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

	return { pointer, menu: openMenus()[0].getBoundingClientRect() };
}

/**
 * The edited rows of a card, leaving out those of the cards nested in it.
 * @param card The card.
 * @returns The rows.
 */
function _ownRowsOf(card: HTMLElement): HTMLElement[] {
	return Array.from(card.querySelectorAll<HTMLElement>('.statement-line.is-editable')).filter(row => row.closest('.resource-card') === card);
}

/**
 * The gutter of a row before its cells, a part of an edited row that is not a text field, whose
 * right-click opens the menu of the row rather than that of the browser.
 * @param row The row.
 * @returns The gutter.
 */
function _gutterOf(row: HTMLElement): HTMLElement {
	return row.querySelector<HTMLElement>(':scope > .row-gutter.is-start')!;
}

describe('useMenu, in a browser', () => {
	it('opens the menu of a ⋮ button under the button, over everything laid out after it', async () => {
		const { card } = await renderCard();
		const button = card.querySelector<HTMLElement>('.resource-card-menu .icon-button')!;

		await clickOn(button);
		await expect.poll(() => openMenus().length).toBe(1);

		const cover = coverPage();

		try {
			const menu = openMenus()[0];
			const box = menu.getBoundingClientRect();
			const anchor = button.closest('.resource-card-menu')!.getBoundingClientRect();

			expect(Math.abs(box.top - anchor.bottom)).toBeLessThanOrEqual(1);
			expect(Math.abs(box.right - anchor.right)).toBeLessThanOrEqual(1);
			expect(menu.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))).toBe(true);
		} finally {
			cover.remove();
		}
	});

	it.each([
		['the title bar of the card', (card: HTMLElement) => card.querySelector<HTMLElement>('.resource-card-title-bar')!, 'middle'],
		['the type label in the header of the nested card', (_card: HTMLElement, nested: HTMLElement) => nested.querySelector<HTMLElement>('.statement-line.is-card-header > .statement-cells > .statement-predicate')!, 'middle'],
		['the gutter of the nested card', (_card: HTMLElement, nested: HTMLElement) => nested, 'left']
	] as const)('opens the menu at the pointer on a right-click on %s', async (_name, targetOf, column) => {
		const { card, nested } = await renderCard();
		const target = targetOf(card, nested);
		const { width, height } = target.getBoundingClientRect();
		const x = column === 'left' ? 2 : Math.round(width / 2);

		for (const y of [2, Math.round(height / 2)]) {
			const { pointer, menu } = await rightClick(target, x, y);

			// The menu starts at the pointer, or ends there where it would run past the edge of the view.
			expect(Math.min(Math.abs(menu.left - pointer.x), Math.abs(menu.right - pointer.x))).toBeLessThanOrEqual(1);
			expect(Math.abs(menu.top - pointer.y)).toBeLessThanOrEqual(1);
		}
	});

	it.each([
		['the card', (card: HTMLElement) => _ownRowsOf(card).slice(-1)[0]],
		['the nested card', (_card: HTMLElement, nested: HTMLElement) => _ownRowsOf(nested)[1]]
	] as const)('opens the menu of a row of %s under its handle on a right-click wherever the row has no text field', async (_name, rowOf) => {
		const { card, nested } = await renderCard();
		const row = rowOf(card, nested);
		const gutter = _gutterOf(row);
		const handle = row.querySelector<HTMLElement>(':scope > .row-gutter > .row-handle')!;
		const { width, height } = gutter.getBoundingClientRect();

		for (const y of [2, Math.round(height / 2)]) {
			const { menu } = await rightClick(gutter, Math.round(width / 2), y);
			const icon = handle.querySelector('vscode-icon')!.getBoundingClientRect();

			expect(Math.abs(menu.left - handle.getBoundingClientRect().left)).toBeLessThanOrEqual(1);
			expect(menu.top).toBeGreaterThan(icon.bottom);
			expect(menu.top - icon.bottom).toBeLessThanOrEqual(8);
		}
	});

	it('opens the menu to the left of the pointer where it would run past the right edge of the view', async () => {
		const { nested } = await renderCard();
		const width = document.documentElement.clientWidth;

		document.querySelector<HTMLElement>('.form-block')!.style.width = `${width - 20}px`;
		await new Promise(resolve => requestAnimationFrame(resolve));

		// The room of the box at its right edge, beside the header, is no text field.
		const { pointer, menu } = await rightClick(nested, nested.getBoundingClientRect().width - 3, 8);

		expect(menu.right).toBeLessThanOrEqual(width);
		expect(Math.abs(menu.right - pointer.x)).toBeLessThanOrEqual(1);
	});

	it('keeps one menu open: a right-click elsewhere closes the menu its ⋮ button opened', async () => {
		const { card, nested } = await renderCard();

		await clickOn(card.querySelector<HTMLElement>('.resource-card-menu .icon-button')!);
		await expect.poll(openMenuNames).toEqual(['Actions for the resource']);

		await clickOn(nested.querySelector<HTMLElement>('.statement-line.is-card-header')!, { button: 'right', position: { x: 60, y: 8 } });

		await expect.poll(openMenuNames).toEqual(['Actions for the node']);
	});

	it('closes the open menu on a right-click in a text field, which keeps the menu of the browser', async () => {
		const { card, nested } = await renderCard();

		await clickOn(card.querySelector<HTMLElement>('.resource-card-menu .icon-button')!);
		await expect.poll(() => openMenus().length).toBe(1);

		await clickOn(within(_ownRowsOf(nested)[1]).getByLabelText('Value 1'), { button: 'right' });

		await expect.poll(() => openMenus().length).toBe(0);
	});

	it('opens a menu from its ⋮ button at once after a right-click closed it, and closes it by the same button', async () => {
		const { card, nested } = await renderCard();
		const button = card.querySelector<HTMLElement>('.resource-card-menu .icon-button')!;

		await clickOn(button);
		await expect.poll(openMenuNames).toEqual(['Actions for the resource']);

		await clickOn(nested.querySelector<HTMLElement>('.statement-line.is-card-header')!, { button: 'right', position: { x: 60, y: 8 } });
		await expect.poll(openMenuNames).toEqual(['Actions for the node']);

		await clickOn(button);
		await expect.poll(openMenuNames).toEqual(['Actions for the resource']);

		await clickOn(button);
		await expect.poll(openMenuNames).toEqual([]);
	});

	it('puts the focus on the first item that can be chosen, moves it round those with the arrows, Home and End, and returns it on Escape', async () => {
		const { card } = await renderCard();
		const field = card.querySelector<HTMLElement>('.literal-field-input')!;

		// The sticky title bar lies over the label row in this layout, so the field is focused directly.
		await act(async () => field.focus());
		await clickOn(card.querySelector<HTMLElement>('.resource-card-menu .icon-button')!);
		await expect.poll(focusedItem).toBe('Add property');

		await userEvent.keyboard('{ArrowUp}');
		expect(focusedItem()).toBe('Remove resource');

		await userEvent.keyboard('{ArrowDown}');
		expect(focusedItem()).toBe('Add property');

		await userEvent.keyboard('{End}');
		expect(focusedItem()).toBe('Remove resource');

		await userEvent.keyboard('{Home}');
		expect(focusedItem()).toBe('Add property');

		await userEvent.keyboard('{Escape}');

		expect(openMenus()).toEqual([]);
		expect(document.activeElement).toBe(field);
	});

	it('skips the items that cannot be chosen, closes on Tab and acts on a click, which returns the focus first', async () => {
		const { nested } = await renderCard();
		const row = _ownRowsOf(nested).filter(candidate => !candidate.classList.contains('is-card-header'))[0];
		const field = within(row).getByLabelText('Value 1');

		await userEvent.click(field);
		// A row shows no ⋮ button: its menu opens by its key, which VS Code hands over as a command.
		await runCommand('openMenu', field);
		await expect.poll(focusedItem).toBe('Insert property above');

		await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');

		// Move up is dimmed on the first row.
		expect(focusedItem()).toBe('Move down');

		await userEvent.keyboard('{Tab}');

		expect(openMenus()).toEqual([]);
		expect(document.activeElement).toBe(field);

		await userEvent.click(field);
		await runCommand('openMenu', field);
		await expect.poll(openMenus).toHaveLength(1);
		await userEvent.click(within(openMenus()[0]).getByRole('menuitem', { name: 'Insert property below' }));

		await expect.poll(() => document.activeElement?.closest('.statement-line')?.getAttribute('aria-label')).toBe('New statement');
	});
});
