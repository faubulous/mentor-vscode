import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { act, fireEvent, render, within } from '@testing-library/react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { TEST_NAMESPACES, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { BlankNode } from '@rdfjs/types';
import { coverPage, expectMenuUnder, runCommand } from '@src/utilities/mocks/webview-test-utils';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from '../components/resource-card';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));


/**
 * A value of a row that is a blank node, shown as a nested card.
 * @param node The blank node.
 * @returns The value.
 */
function nestedValueOf(node: BlankNode) {
	return { term: node, editable: true, nested: { term: node, propertyCount: 3 } };
}

/**
 * The body of the card of a blank node, with a label, a comment and a link, the link being a
 * nested card of another blank node where one is given.
 * @param node The blank node.
 * @param innerNode The blank node the link goes to, if any.
 * @returns The body.
 */
function nodeCardBodyOf(node: BlankNode, innerNode?: BlankNode) {
	return withAnchors({
		subject: node,
		predicates: [
			createProperty('rdfs:label', [createLiteralView('value of rdfs:label')]),
			createProperty('rdfs:comment', [createLiteralView('value of rdfs:comment')]),
			createProperty('rdfs:seeAlso', [innerNode ? nestedValueOf(innerNode) : createLiteralView('value of rdfs:seeAlso')])
		]
	});
}

/**
 * Render an expanded, edited card with a label and blank nodes, whose nested cards are expanded and
 * have rows of their own.
 * @param nodeIds The identifiers of the blank nodes, one nested card each.
 * @param innerNodeId The identifier of a blank node the first nested card links to, shown as a
 * collapsed card nested in it, if any.
 * @returns The card, its first nested card and all its nested cards.
 */
async function renderCard(nodeIds: readonly string[] = ['b1'], innerNodeId?: string): Promise<{ card: HTMLElement; nested: HTMLElement; nestedCards: HTMLElement[] }> {
	const nodes = nodeIds.map(id => RdfDataFactory.blankNode(id));
	const innerNodes = innerNodeId ? [RdfDataFactory.blankNode(innerNodeId)] : [];
	const nodeCardBodies = [...nodes.map((node, index) => nodeCardBodyOf(node, index === 0 ? innerNodes[0] : undefined)), ...innerNodes.map(node => nodeCardBodyOf(node))];
	const nodeSummaries = [...nodes, ...innerNodes].map(node => createResourceListItem(node.value, { subject: node }));
	const cardBody = withAnchors(createTestCardBody([
		createProperty('rdfs:label', [createLiteralView('Tree')]),
		createProperty('rdfs:comment', nodes.map(nestedValueOf))
	]));
	const listItem = createResourceListItem('Tree', { subject: cardBody.subject });
	const editing = new EditingController(createEditingHostStub());

	render(
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible', '--form-context-bar-height': '0px' } as React.CSSProperties}>
			<FormEditorContext.Provider value={{ readOnly: false, editing, namespaces: NAMESPACES, languageTags: {}, resources: [], onRemoveResource: () => undefined }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 1000 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody, ...nodeCardBodies], nodeSummaries)} expanded onToggle={() => undefined} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	const card = document.querySelector<HTMLElement>('.resource-card:not(.is-nested)')!;
	const nestedCards = Array.from(card.querySelectorAll<HTMLElement>('.resource-card.is-nested'));

	for (const nested of nestedCards) {
		await userEvent.click(within(nested).getByRole('button', { name: 'Expand' }));
		await expect.poll(() => nested.querySelectorAll('.statement-line:not(.is-types-row)').length).toBe(3);
	}

	return { card, nested: nestedCards[0], nestedCards };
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
 * The expander of a card, which the menu of the card opens under by its key.
 * @param card The card.
 * @returns The expander.
 */
function expanderOf(card: HTMLElement): HTMLElement {
	return card.querySelector<HTMLElement>(':scope > .resource-card-title-bar > .card-expander')!;
}

/**
 * The expander of a nested card, which the menu of the nested card opens under by its key.
 * @param nested The nested card.
 * @returns The expander.
 */
function nestedExpanderOf(nested: HTMLElement): HTMLElement {
	return nested.querySelector<HTMLElement>(':scope > .nested-card-title-bar .card-expander')!;
}

/**
 * Open the menu of a card by its key, Shift+F10, which VS Code hands over as a command, leaving the
 * focus where it is.
 * @param card The card.
 */
async function openCardMenu(card: HTMLElement): Promise<void> {
	await runCommand('openMenu', expanderOf(card));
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
	it('opens the menu of a card by its key under its expander, over everything laid out after it, as the card has no button for it', async () => {
		const { card } = await renderCard();

		expect(card.querySelector('[aria-label="More actions"]')).toBeNull();

		await openCardMenu(card);
		await expect.poll(() => openMenus().length).toBe(1);

		const cover = coverPage();

		try {
			const menu = openMenus()[0];
			const box = menu.getBoundingClientRect();

			expectMenuUnder(menu, expanderOf(card));
			expect(menu.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))).toBe(true);
		} finally {
			cover.remove();
		}
	});

	it('opens the menu of a nested card by its key under its own expander, not under that of another nested card', async () => {
		const { nestedCards } = await renderCard(['b1', 'b2']);
		const [first, second] = nestedCards;
		const expander = nestedExpanderOf(first);

		await runCommand('openMenu', expander);
		await expect.poll(openMenuNames).toEqual(['Actions for the node']);

		expect(first.contains(openMenus()[0])).toBe(true);
		expect(second.getBoundingClientRect().top).toBeGreaterThan(expander.getBoundingClientRect().bottom);
		expectMenuUnder(openMenus()[0], expander);
	});

	it('opens the menus of a nested card and of a card nested in it each under its own expander', async () => {
		const { nested } = await renderCard(['b1'], 'b2');
		const inner = nested.querySelector<HTMLElement>('.resource-card.is-nested')!;

		for (const card of [nested, inner]) {
			await runCommand('openMenu', nestedExpanderOf(card));
			await expect.poll(openMenuNames).toEqual(['Actions for the node']);

			expectMenuUnder(openMenus()[0], nestedExpanderOf(card));

			await act(async () => fireEvent.keyDown(openMenus()[0], { key: 'Escape' }));
			await expect.poll(() => openMenus().length).toBe(0);
		}
	});

	it.each([
		['the title bar of the card', (card: HTMLElement) => card.querySelector<HTMLElement>('.resource-card-title-bar')!, 'middle'],
		['the title bar of the nested card', (_card: HTMLElement, nested: HTMLElement) => nested.querySelector<HTMLElement>('.nested-card-title-bar')!, 'middle'],
		['the room of the nested card before its rows', (_card: HTMLElement, nested: HTMLElement) => nested, 'left']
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

	it('opens the menu of a row of the card at the pointer on a right-click wherever the row has no text field', async () => {
		const { card } = await renderCard();
		const row = _ownRowsOf(card).slice(-1)[0];
		const gutter = _gutterOf(row);
		const { width, height } = gutter.getBoundingClientRect();

		for (const y of [2, Math.round(height / 2)]) {
			const { pointer, menu } = await rightClick(gutter, Math.round(width / 2), y);

			expect(Math.abs(menu.left - pointer.x)).toBeLessThanOrEqual(1);
			expect(Math.abs(menu.top - pointer.y)).toBeLessThanOrEqual(1);
		}
	});


	it('opens the menu to the left of the pointer where it would run past the right edge of the view', async () => {
		const { nested } = await renderCard();
		const width = document.documentElement.clientWidth;

		document.querySelector<HTMLElement>('.form-block')!.style.width = `${width - 20}px`;
		await new Promise(resolve => requestAnimationFrame(resolve));

		// The room of the box at its right edge, beside the title bar, is no text field.
		const { pointer, menu } = await rightClick(nested, nested.getBoundingClientRect().width - 3, 8);

		expect(menu.right).toBeLessThanOrEqual(width);
		expect(Math.abs(menu.right - pointer.x)).toBeLessThanOrEqual(1);
	});

	it('keeps one menu open: a right-click elsewhere closes the menu its key opened', async () => {
		const { card, nested } = await renderCard();

		await openCardMenu(card);
		await expect.poll(openMenuNames).toEqual(['Actions for the resource']);

		await clickOn(nested.querySelector<HTMLElement>('.nested-card-title-bar')!, { button: 'right', position: { x: 60, y: 8 } });

		await expect.poll(openMenuNames).toEqual(['Actions for the node']);
	});

	it('opens the menu of a literal on a right-click in its text, which closes the menu open before', async () => {
		const { card, nested } = await renderCard();

		await openCardMenu(card);
		await expect.poll(() => openMenus().length).toBe(1);

		await clickOn(within(_ownRowsOf(nested)[1]).getByLabelText('Value 1'), { button: 'right' });

		await expect.poll(openMenuNames).toEqual(['Actions for Value 1']);
	});

	it('opens the menu of a card by its key at once after a right-click closed it', async () => {
		const { card, nested } = await renderCard();

		await openCardMenu(card);
		await expect.poll(openMenuNames).toEqual(['Actions for the resource']);

		await clickOn(nested.querySelector<HTMLElement>('.nested-card-title-bar')!, { button: 'right', position: { x: 60, y: 8 } });
		await expect.poll(openMenuNames).toEqual(['Actions for the node']);

		await openCardMenu(card);
		await expect.poll(openMenuNames).toEqual(['Actions for the resource']);
	});

	it('puts the focus on the first item that can be chosen, moves it round those with the arrows, Home and End, and returns it on Escape', async () => {
		const { card } = await renderCard();
		const field = card.querySelector<HTMLElement>('.literal-field-input')!;

		// The sticky title bar lies over the label row in this layout, so the field is focused directly.
		await act(async () => field.focus());
		await openCardMenu(card);
		await expect.poll(focusedItem).toBe('Collapse');

		await userEvent.keyboard('{ArrowUp}');
		expect(focusedItem()).toBe('Remove');

		await userEvent.keyboard('{ArrowDown}');
		expect(focusedItem()).toBe('Collapse');

		await userEvent.keyboard('{End}');
		expect(focusedItem()).toBe('Remove');

		await userEvent.keyboard('{Home}');
		expect(focusedItem()).toBe('Collapse');

		await userEvent.keyboard('{Escape}');

		expect(openMenus()).toEqual([]);
		expect(document.activeElement).toBe(field);
	});

	it('offers only the items that can be chosen, closes on Tab and acts on a click, which returns the focus first', async () => {
		const { nested } = await renderCard();
		const row = _ownRowsOf(nested).filter(candidate => !candidate.classList.contains('is-types-row'))[0];
		const field = within(row).getByLabelText('Value 1');

		await userEvent.click(field);
		// The menu of a row opens by its key on the row, which VS Code hands over as a command; in a field it would open the menu of the value.
		await runCommand('openMenu', row);
		await expect.poll(focusedItem).toBe('Insert Above');

		await userEvent.keyboard('{ArrowDown}{ArrowDown}');

		// Move Up is left out on the first row.
		expect(focusedItem()).toBe('Move Down');

		await userEvent.keyboard('{Tab}');

		expect(openMenus()).toEqual([]);
		expect(document.activeElement).toBe(field);

		await userEvent.click(field);
		await runCommand('openMenu', row);
		await expect.poll(openMenus).toHaveLength(1);
		await userEvent.click(within(openMenus()[0]).getByRole('menuitem', { name: 'Insert Below' }));

		await expect.poll(() => document.activeElement?.closest('.statement-line')?.getAttribute('aria-label')).toBe('New statement');
	});
});
