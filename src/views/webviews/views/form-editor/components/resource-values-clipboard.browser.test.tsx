import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, fireEvent, render, within } from '@testing-library/react';
import { StatementValue } from '@src/services/editing/statement-value';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createListView, createProperty, createTestCardBody } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { IFormClipboardService } from '../services/form-clipboard-service.interface';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { StatementList } from './statement-list';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * The property the list is the value of.
 */
const MEMBERS = `${EXAMPLE_NAMESPACE}members`;

/**
 * A property whose value is a list of three resources, the list written at the anchor 500 and its
 * items at the anchors 510, 520 and 530.
 */
const CARD_BODY = createTestCardBody([createProperty('ex:members', [createListView(500, [createIriView('ex:A', 'A'), createIriView('ex:B', 'B'), createIriView('ex:C', 'C')])])]);

/**
 * Render the edited statements with the list of three resources, with a clipboard that records what
 * it is given to copy and reads any pasted text as the values given, and put the caret at the end of
 * the box of the items of the list.
 * @param pasted The values pasted text reads as, or none for text that states none.
 * @returns The host the edits go to, what was copied, the field of the list and the input of its box.
 */
async function renderList(pasted?: StatementValue[]) {
	const host = createEditingHostStub();
	const copied: { values: StatementValue[]; version: number }[] = [];
	const clipboard: IFormClipboardService = {
		copy: (values, version) => copied.push({ values: [...values], version }),
		readPasted: () => Promise.resolve(pasted),
		copyResource: () => undefined,
		copyStatement: () => undefined,
		readPastedProperties: () => Promise.resolve(undefined),
		readText: () => Promise.resolve('pasted text')
	};
	const dataService = createResourceDataServiceStub([CARD_BODY]);

	render(
		<div className="form-editor">
			<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(host), clipboard, namespaces: NAMESPACES, languageTags: {} }}>
				<article className="resource-card is-expanded" style={{ width: 800 }}>
					<div className="resource-card-body">
						<StatementList cardBody={CARD_BODY} dataService={dataService} depth={0} visited={[CARD_BODY.subject]} />
					</div>
				</article>
			</FormEditorContext.Provider>
			<button type="button" className="outside">Outside</button>
		</div>
	);

	const field = document.querySelector<HTMLElement>('.list-value-field')!;
	const input = within(field.querySelector<HTMLElement>('.resource-values')!).getAllByLabelText('New value')[0] as unknown as HTMLElement & { value: string };

	await userEvent.click(input);

	return { host, copied, field, input, version: dataService.version };
}

/**
 * The edit that writes the list anew with some items.
 * @param items The items of the list.
 * @returns The operation.
 */
function listWrittenWith(items: StatementValue[]): unknown {
	return { op: 'setValues', subject: TEST_SUBJECT, predicate: MEMBERS, values: [{ kind: 'list', items }] };
}

/**
 * The items the document writes at some anchors, as an edit keeps them.
 * @param anchors The anchors of the items.
 * @returns The values.
 */
function existingAt(...anchors: number[]): StatementValue[] {
	return anchors.map(anchor => ({ kind: 'existing', anchor }));
}

/**
 * A resource of the example namespace as a value.
 * @param name The local name of the resource.
 * @returns The value.
 */
function termOf(name: string): StatementValue {
	return { kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}${name}`) };
}

/**
 * Dispatch a clipboard event on an element, as Copy, Cut and Paste of VS Code do in a webview.
 * @param element The element.
 * @param type The event.
 * @param text The text the clipboard holds, for a paste.
 * @returns Whether the event was left to the browser.
 */
function clipboardEvent(element: HTMLElement, type: 'copy' | 'cut' | 'paste', text = ''): boolean {
	const clipboardData = new DataTransfer();

	clipboardData.setData('text/plain', text);

	let notCancelled = true;

	act(() => {
		notCancelled = element.dispatchEvent(new ClipboardEvent(type, { bubbles: true, cancelable: true, composed: true, clipboardData }));
	});

	return notCancelled;
}

/**
 * The labels of the selected pills of a list.
 * @param field The field of the list.
 * @returns The labels.
 */
function selectedOf(field: HTMLElement): string[] {
	return Array.from(field.querySelectorAll('.is-selected')).map(element => element.textContent ?? '');
}

/**
 * The element of the pill of an item.
 * @param field The field of the list.
 * @param label The label of the item.
 * @returns The element that holds the pill.
 */
function pillOf(field: HTMLElement, label: string): HTMLElement {
	return within(field).getByText(label).closest<HTMLElement>('[data-list-item-index]')!;
}

/**
 * The labels of the pills of a list, in order.
 * @param field The field of the list.
 * @returns The labels.
 */
function pillsOf(field: HTMLElement): string[] {
	return Array.from(field.querySelectorAll('.resource-values [data-list-item-index]'), pill => pill.textContent ?? '');
}

/**
 * What the box of a list tells screen readers.
 * @param field The field of the list.
 * @returns The text.
 */
function statusOf(field: HTMLElement): string | null | undefined {
	return field.querySelector('.resource-values-status')?.textContent;
}

/**
 * The box of the items of a list.
 * @param field The field of the list.
 * @returns The box.
 */
function boxOf(field: HTMLElement): HTMLElement {
	return field.querySelector<HTMLElement>('.resource-values')!;
}

describe('ResourceValues of a list, the clipboard and selecting by the pointer in a browser', () => {
	it('copies the selected items by their anchors in the version of the document, and cut also removes them and writes the list at once', async () => {
		const { host, copied, field, input, version } = await renderList();

		await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}');

		expect(clipboardEvent(input, 'copy')).toBe(false);
		expect(copied).toEqual([{ values: existingAt(520, 530).map(value => ({ ...value, kind: 'copy' })), version }]);
		expect(statusOf(field)).toBe('Copied 2 values');

		expect(clipboardEvent(input, 'cut')).toBe(false);
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(copied).toHaveLength(2);
		expect(pillsOf(field)).toEqual(['A']);
		expect(statusOf(field)).toBe('Cut 2 values');
		expect(host.submitted[0].operations).toEqual([listWrittenWith(existingAt(510))]);
	});

	it('leaves Copy to the browser where nothing is selected, and copies typed text as text', async () => {
		const { copied, input } = await renderList();

		expect(clipboardEvent(input, 'copy')).toBe(true);

		await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}x');

		expect(clipboardEvent(input, 'copy')).toBe(true);
		expect(copied).toEqual([]);
	});

	it('adds the IRIs pasted text states as items where the caret stands, and writes the list', async () => {
		const { host, input } = await renderList([termOf('D'), termOf('E')]);

		await userEvent.keyboard('{ArrowLeft}');

		expect(clipboardEvent(input, 'paste', 'ex:D, ex:E')).toBe(false);
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([listWrittenWith([...existingAt(510, 520), termOf('D'), termOf('E'), ...existingAt(530)])]);
	});

	it('takes pasted text that states no values as typed into the input', async () => {
		const { host, input } = await renderList();

		clipboardEvent(input, 'paste', 'just words');

		await expect.poll(() => input.value).toBe('just words');
		expect(host.submitted).toEqual([]);
	});

	it('takes a node pasted into a list as typed text, as a list holds no nodes it writes anew', async () => {
		const { host, input } = await renderList([{ kind: 'node', statements: [] }]);

		clipboardEvent(input, 'paste', '[ ]');

		await expect.poll(() => input.value).toBe('[ ]');
		expect(host.submitted).toEqual([]);
	});

	it('selects the items a press in a gap is dragged across, from the gap it started in', async () => {
		const { field } = await renderList();
		const box = boxOf(field);
		const first = pillOf(field, 'A').getBoundingClientRect();
		const second = pillOf(field, 'B').getBoundingClientRect();
		const y = first.top + first.height / 2;

		// The pointer is over the pill it moves across, on its far side.
		fireEvent.mouseDown(box, { button: 0, clientX: first.left - 1, clientY: y });
		fireEvent.mouseMove(pillOf(field, 'B'), { clientX: second.right - 2, clientY: y });

		expect(selectedOf(field)).toEqual(['A', 'B']);

		fireEvent.mouseUp(box, { clientX: second.right - 2, clientY: y });
		fireEvent.mouseMove(pillOf(field, 'A'), { clientX: first.left + 2, clientY: y });

		expect(selectedOf(field)).toEqual(['A', 'B']);
	});

	it('selects the items a press on the input after them is dragged across, as the input takes the room after the pills', async () => {
		const { field, input } = await renderList();
		const inputBounds = input.getBoundingClientRect();
		const second = pillOf(field, 'B').getBoundingClientRect();
		const y = second.top + second.height / 2;

		fireEvent.mouseDown(input, { button: 0, clientX: inputBounds.left + 4, clientY: inputBounds.top + inputBounds.height / 2 });
		fireEvent.mouseMove(pillOf(field, 'B'), { clientX: second.left + 2, clientY: y });

		expect(selectedOf(field)).toEqual(['B', 'C']);

		fireEvent.mouseUp(input);
	});

	it('joins selected pills side by side into one band, from the caret over the gaps between them, as selected text shows', async () => {
		const { field, input } = await renderList();
		const bandOf = (label: string): DOMRect => pillOf(field, label).querySelector('.resource-value')!.getBoundingClientRect();
		const text = input.shadowRoot!.querySelector('input')!;
		const style = getComputedStyle(text);

		await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}');

		// The caret stands where the text of the input starts.
		const caret = text.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);

		expect(pillOf(field, 'A').className).not.toContain('is-selection-');
		expect(bandOf('B').left).toBeCloseTo(caret, 1);
		expect(bandOf('B').right).toBeCloseTo(bandOf('C').left, 1);
		expect(pillOf(field, 'C').className).not.toContain('is-selection-reaches-caret');
		expect(getComputedStyle(pillOf(field, 'C').querySelector('.resource-value')!).borderTopRightRadius).toBe('0px');
	});

	it('keeps the pills where they stand while the caret moves among them', async () => {
		const { field } = await renderList();
		const places = (): number[] => ['A', 'B', 'C'].map(label => pillOf(field, label).getBoundingClientRect().left);
		const atEnd = places();

		for (const expected of ['2', '1', '0']) {
			await userEvent.keyboard('{ArrowLeft}');

			expect(boxOf(field).getAttribute('data-caret')).toBe(expected);
			expect(places()).toEqual(atEnd);
		}
	});

	it('puts the caret beside a pressed pill on its nearer side, and selects the pills a press on a pill is dragged across', async () => {
		const { field } = await renderList();
		const first = pillOf(field, 'A').getBoundingClientRect();
		const third = pillOf(field, 'C').getBoundingClientRect();
		const y = first.top + first.height / 2;

		expect(pillOf(field, 'A').getAttribute('draggable')).toBe('false');

		fireEvent.mouseDown(pillOf(field, 'A'), { button: 0, clientX: first.right - 2, clientY: y });

		expect(boxOf(field).getAttribute('data-caret')).toBe('1');

		fireEvent.mouseMove(pillOf(field, 'C'), { clientX: third.right - 2, clientY: y });

		expect(selectedOf(field)).toEqual(['B', 'C']);

		fireEvent.mouseUp(pillOf(field, 'C'));
	});

	it('moves the selection a selected pill is dragged by, writes the list, and tells screen readers where the items went', async () => {
		const { host, field } = await renderList();
		const source = pillOf(field, 'B').getBoundingClientRect();
		const target = pillOf(field, 'A').getBoundingClientRect();

		await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}');
		await userEvent.dragAndDrop(pillOf(field, 'B'), pillOf(field, 'A'), { sourcePosition: { x: 4, y: source.height / 2 }, targetPosition: { x: 2, y: target.height / 2 } });
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([listWrittenWith(existingAt(520, 530, 510))]);
		expect(statusOf(field)).toBe('Moved 2 values to place 1 of 3');
	});

	it('moves an item by Alt with an arrow, writes the list, and tells screen readers where it went', async () => {
		const { host, field } = await renderList();

		await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}{Alt>}{ArrowLeft}{/Alt}');
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([listWrittenWith(existingAt(510, 530, 520))]);
		expect(statusOf(field)).toBe('Moved C to place 2 of 3');
	});
});

describe('ResourceValues of a list, its context menu in a browser', () => {
	/**
	 * The items of the open menu, each by its name and its key after it.
	 * @returns The items.
	 */
	function menuItems(): string[] {
		const menu = document.querySelector<HTMLElement>('.form-menu[aria-label="Actions for the value"]');

		return menu ? within(menu).getAllByRole('menuitem', { hidden: true }).map(item => `${item.querySelector('.form-menu-label')?.textContent} ${item.querySelector('.form-menu-key')?.textContent ?? ''}`.trim()) : [];
	}

	/**
	 * Choose an item of the open menu.
	 * @param name The name of the item.
	 */
	async function choose(name: string): Promise<void> {
		await userEvent.click(within(document.querySelector<HTMLElement>('.form-menu')!).getByRole('menuitem', { name }));
	}

	it('opens the menu of an item on a right-click on its pill, marks the item while it is open, and removes it from the menu', async () => {
		const { host, field } = await renderList();
		const pill = pillOf(field, 'B');

		await userEvent.click(pill, { button: 'right' });

		// A list holds no blank node it writes anew, so the menu offers none to insert.
		await expect.poll(menuItems).toEqual(['Insert Resource', 'Cut Ctrl+X', 'Copy Ctrl+C', 'Paste Ctrl+V', 'Copy IRI', 'Remove Backspace']);

		expect(pill.classList.contains('is-menu-target')).toBe(true);

		await choose('Remove');
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([listWrittenWith(existingAt(510, 530))]);
		expect(pillsOf(field)).toEqual(['A', 'C']);
		expect(pill.classList.contains('is-menu-target')).toBe(false);
	});

	it('opens the menu of the item the caret touches by its key, and the menu of the box while text is typed', async () => {
		const { input } = await renderList();

		await runCommand('openMenu', input);
		await expect.poll(menuItems).toContain('Remove Backspace');

		await userEvent.keyboard('{Escape}');
		await userEvent.keyboard('x');
		await runCommand('openMenu', input);

		await expect.poll(menuItems).toEqual(['Insert Resource', 'Paste Ctrl+V']);
	});

	it('pastes the items on the clipboard after the item whose menu was opened, and writes the list', async () => {
		const { host, field } = await renderList([termOf('D')]);

		await userEvent.click(pillOf(field, 'A'), { button: 'right' });
		await expect.poll(menuItems).toContain('Paste Ctrl+V');
		await choose('Paste');
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([listWrittenWith([...existingAt(510), termOf('D'), ...existingAt(520, 530)])]);
	});
});
