import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, fireEvent, render, within } from '@testing-library/react';
import { RDF, RDFS } from '@faubulous/mentor-rdf';
import { StatementValue } from '@src/services/editing/statement-value';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createListView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { ResourceCardBodyData, TermData } from '../form-editor-model';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { IFormClipboardService } from '../services/form-clipboard-service.interface';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { StatementList } from './statement-list';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * A row of three resources, written at the anchors 110, 120 and 130.
 */
const CARD_BODY = withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B'), createIriView('ex:C', 'C')])]));

/**
 * Render an edited row, of three resources unless other statements are given, with a clipboard
 * that records what it is given to copy and reads any pasted text as the values given, and put the
 * caret at the end of a box of the row.
 * @param pasted The values pasted text reads as, or none for text that states none.
 * @param cardBody The statements of the row.
 * @param boxSelector The box the caret goes into.
 * @returns The host the edits go to, what was copied, the row and the input of the box.
 */
async function renderRow(pasted?: StatementValue[], cardBody: ResourceCardBodyData = CARD_BODY, boxSelector = '.resource-values') {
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
	const dataService = createResourceDataServiceStub([cardBody]);

	render(
		<div className="form-editor">
			<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(host), clipboard, namespaces: NAMESPACES, languageTags: {} }}>
				<article className="resource-card is-expanded" style={{ width: 800 }}>
					<div className="resource-card-body">
						<StatementList cardBody={cardBody} dataService={dataService} depth={0} visited={[cardBody.subject]} />
					</div>
				</article>
			</FormEditorContext.Provider>
			<button type="button" className="outside">Outside</button>
		</div>
	);

	const row = document.querySelector<HTMLElement>('.statement-line:not(.is-types-row)')!;
	const input = within(row.querySelector<HTMLElement>(boxSelector)!).getAllByLabelText('New value')[0] as unknown as HTMLElement & { value: string };

	await userEvent.click(input);

	return { host, copied, row, input, version: dataService.version };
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
 * The labels of the selected pills of a row.
 * @param row The row.
 * @returns The labels.
 */
function selectedOf(row: HTMLElement): string[] {
	return Array.from(row.querySelectorAll('.is-selected')).map(element => element.textContent ?? '');
}

/**
 * The element of the pill of a value.
 * @param row The row.
 * @param label The label of the value.
 * @returns The element that holds the pill.
 */
function pillOf(row: HTMLElement, label: string): HTMLElement {
	return within(row).getByText(label).closest<HTMLElement>('[data-value-index]')!;
}

/**
 * What the box of a row tells screen readers.
 * @param row The row.
 * @returns The text.
 */
function statusOf(row: HTMLElement): string | null | undefined {
	return row.querySelector('.resource-values-status')?.textContent;
}

describe('ResourceValues, the clipboard and selecting by the pointer in a browser', () => {
	it('copies the selected values by their anchors in the version of the row, and cut also removes them', async () => {
		const { host, copied, row, input, version } = await renderRow();

		await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}');

		expect(clipboardEvent(input, 'copy')).toBe(false);
		expect(copied).toEqual([{ values: [{ kind: 'copy', anchor: 120 }, { kind: 'copy', anchor: 130 }], version }]);
		expect(statusOf(row)).toBe('Copied 2 values');


		expect(clipboardEvent(input, 'cut')).toBe(false);

		// The values go as Backspace removes them, written once the row is left.
		expect(copied).toHaveLength(2);
		expect(Array.from(row.querySelectorAll('[data-value-index]'), pill => pill.textContent)).toEqual(['A']);
		expect(statusOf(row)).toBe('Cut 2 values');

		await act(async () => userEvent.click(document.querySelector<HTMLElement>('.outside')!));
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, values: [{ kind: 'existing', anchor: 110 }] }]);
	});

	it('leaves Copy to the browser where nothing is selected, and copies typed text as text', async () => {
		const { copied, input } = await renderRow();

		expect(clipboardEvent(input, 'copy')).toBe(true);

		await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}x');

		expect(clipboardEvent(input, 'copy')).toBe(true);
		expect(copied).toEqual([]);
	});

	it('adds the values pasted text states where the caret stands, nodes with all they hold, and writes them', async () => {
		const node: StatementValue = { kind: 'node', statements: [{ predicate: RDF.type, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}D`) }] }] };
		const { host, input } = await renderRow([{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}E`) }, node]);

		await userEvent.keyboard('{ArrowLeft}');

		expect(clipboardEvent(input, 'paste', 'ex:E, [ a ex:D ]')).toBe(false);
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{
			op: 'setValues',
			subject: TEST_SUBJECT,
			predicate: RDFS.seeAlso,
			values: [{ kind: 'existing', anchor: 110 }, { kind: 'existing', anchor: 120 }, { kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}E`) }, node, { kind: 'existing', anchor: 130 }]
		}]);
	});

	it('takes pasted text that states no values as typed into the input', async () => {
		const { host, input } = await renderRow();

		clipboardEvent(input, 'paste', 'just words');

		await expect.poll(() => input.value).toBe('just words');
		expect(host.submitted).toEqual([]);
	});

	it('selects the values a press in a gap is dragged across, from the gap it started in', async () => {
		const { row } = await renderRow();
		const box = row.querySelector<HTMLElement>('.resource-values')!;
		const first = pillOf(row, 'A').getBoundingClientRect();
		const second = pillOf(row, 'B').getBoundingClientRect();
		const y = first.top + first.height / 2;

		// The pointer is over the pill it moves across, on its far side.
		fireEvent.mouseDown(box, { button: 0, clientX: first.left - 1, clientY: y });
		fireEvent.mouseMove(pillOf(row, 'B'), { clientX: second.right - 2, clientY: y });

		expect(selectedOf(row)).toEqual(['A', 'B']);

		fireEvent.mouseUp(box, { clientX: second.right - 2, clientY: y });
		fireEvent.mouseMove(pillOf(row, 'A'), { clientX: first.left + 2, clientY: y });

		expect(selectedOf(row)).toEqual(['A', 'B']);
	});

	it('selects the values a press on the input after them is dragged across, as the input takes the room after the pills', async () => {
		const { row, input } = await renderRow();
		const field = input.getBoundingClientRect();
		const second = pillOf(row, 'B').getBoundingClientRect();
		const y = second.top + second.height / 2;

		fireEvent.mouseDown(input, { button: 0, clientX: field.left + 4, clientY: field.top + field.height / 2 });
		fireEvent.mouseMove(pillOf(row, 'B'), { clientX: second.left + 2, clientY: y });

		expect(selectedOf(row)).toEqual(['B', 'C']);

		fireEvent.mouseUp(input);
	});

	it('joins selected pills side by side into one band, from the caret over the gaps between them, as selected text shows', async () => {
		const { row, input } = await renderRow();
		const bandOf = (label: string): DOMRect => pillOf(row, label).querySelector('.resource-value')!.getBoundingClientRect();
		const text = input.shadowRoot!.querySelector('input')!;
		const style = getComputedStyle(text);

		await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}');

		// The caret stands where the text of the input starts.
		const caret = text.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);

		expect(pillOf(row, 'A').className).not.toContain('is-selection-');
		expect(bandOf('B').left).toBeCloseTo(caret, 1);
		expect(bandOf('B').right).toBeCloseTo(bandOf('C').left, 1);
		expect(pillOf(row, 'C').className).not.toContain('is-selection-reaches-caret');
		expect(getComputedStyle(pillOf(row, 'C').querySelector('.resource-value')!).borderTopRightRadius).toBe('0px');
	});

	it('takes inferred pills into the caret and the selection, copies them as terms, removes none of them, and writes a value typed among them after the asserted ones', async () => {
		const inferred = (name: string): TermData => ({ ...createIriView(`ex:${name}`, name), editable: false, inferred: true });
		const term = (name: string) => RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}${name}`);
		const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), inferred('B'), inferred('C')])]));
		const { host, copied, row, input } = await renderRow(undefined, cardBody);

		await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}');

		expect(selectedOf(row)).toEqual(['B', 'C']);

		clipboardEvent(input, 'copy');

		expect(copied.map(entry => entry.values)).toEqual([[{ kind: 'term', term: term('B') }, { kind: 'term', term: term('C') }]]);

		await userEvent.keyboard('{Backspace}');

		expect(Array.from(row.querySelectorAll('.resource-value'), pill => pill.textContent)).toEqual(['A', 'B', 'C']);

		await userEvent.keyboard('{ArrowLeft}{ArrowRight}ex:D{Enter}');
		await act(async () => userEvent.click(document.querySelector<HTMLElement>('.outside')!));
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, values: [{ kind: 'existing', anchor: 110 }, { kind: 'term', term: term('D') }] }]);
	});

	it('keeps the pills where they stand while the caret moves among them', async () => {
		const { row } = await renderRow();
		const places = (): number[] => ['A', 'B', 'C'].map(label => pillOf(row, label).getBoundingClientRect().left);
		const atEnd = places();

		for (const expected of ['2', '1', '0']) {
			await userEvent.keyboard('{ArrowLeft}');

			expect(row.querySelector('.resource-values')!.getAttribute('data-caret')).toBe(expected);
			expect(places()).toEqual(atEnd);
		}
	});

	it('puts the caret beside a pressed pill on its nearer side, and selects the pills a press on a pill is dragged across', async () => {
		const { row } = await renderRow();
		const first = pillOf(row, 'A').getBoundingClientRect();
		const third = pillOf(row, 'C').getBoundingClientRect();
		const y = first.top + first.height / 2;

		expect(pillOf(row, 'A').getAttribute('draggable')).toBe('false');

		fireEvent.mouseDown(pillOf(row, 'A'), { button: 0, clientX: first.right - 2, clientY: y });

		expect(row.querySelector('.resource-values')!.getAttribute('data-caret')).toBe('1');

		fireEvent.mouseMove(pillOf(row, 'C'), { clientX: third.right - 2, clientY: y });

		expect(selectedOf(row)).toEqual(['B', 'C']);

		fireEvent.mouseUp(pillOf(row, 'C'));
	});

	it('moves the selection a selected pill is dragged by, and tells screen readers where the values went', async () => {
		const { host, row } = await renderRow();
		const source = pillOf(row, 'B').getBoundingClientRect();
		const target = pillOf(row, 'A').getBoundingClientRect();

		await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{/Shift}');
		await userEvent.dragAndDrop(pillOf(row, 'B'), pillOf(row, 'A'), { sourcePosition: { x: 4, y: source.height / 2 }, targetPosition: { x: 2, y: target.height / 2 } });
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, values: [{ kind: 'existing', anchor: 120 }, { kind: 'existing', anchor: 130 }, { kind: 'existing', anchor: 110 }] }]);
		expect(statusOf(row)).toBe('Moved 2 values to place 1 of 3');
	});

	it('tells screen readers where Alt with an arrow moved a value', async () => {
		const { row } = await renderRow();

		await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}{Alt>}{ArrowLeft}{/Alt}');

		expect(statusOf(row)).toBe('Moved C to place 2 of 3');
	});

	it('adds the IRIs pasted into a list as its items where the caret stands, and takes text that states more as typed', async () => {
		const term = (name: string): StatementValue => ({ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}${name}`) });
		const list = withAnchors(createTestCardBody([createProperty('ex:members', [createListView(500, [createIriView('ex:A', 'A'), createIriView('ex:B', 'B')])])]));
		const { host, input } = await renderRow([term('C'), term('D')], list, '.list-value-field');

		clipboardEvent(input, 'paste', 'ex:C, ex:D');
		await expect.poll(() => host.submitted.length).toBe(1);

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${EXAMPLE_NAMESPACE}members`, values: [{ kind: 'list', items: [{ kind: 'existing', anchor: 510 }, { kind: 'existing', anchor: 520 }, term('C'), term('D')] }] }]);
	});

	it('takes a node pasted into a list as typed text, as a list holds no nodes it writes anew', async () => {
		const list = withAnchors(createTestCardBody([createProperty('ex:members', [createListView(500, [createIriView('ex:A', 'A')])])]));
		const { host, input } = await renderRow([{ kind: 'node', statements: [] }], list, '.list-value-field');

		clipboardEvent(input, 'paste', '[ ]');

		await expect.poll(() => input.value).toBe('[ ]');
		expect(host.submitted).toEqual([]);
	});
});

describe('ResourceValues, its context menu in a browser', () => {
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

	/**
	 * The labels of the pills of a row, in order.
	 * @param row The row.
	 * @returns The labels.
	 */
	function pillsOf(row: HTMLElement): string[] {
		return Array.from(row.querySelectorAll('.resource-values [data-value-index]'), pill => pill.textContent ?? '');
	}

	it('opens the menu of a value on a right-click on its pill, marks the value while it is open, and removes it from the menu', async () => {
		const { row } = await renderRow();
		const pill = pillOf(row, 'B');

		await userEvent.click(pill, { button: 'right' });
		await expect.poll(menuItems).toEqual(['Insert Resource', 'Insert Blank Node', 'Cut Ctrl+X', 'Copy Ctrl+C', 'Paste Ctrl+V', 'Copy IRI', 'Remove Backspace']);

		expect(pill.classList.contains('is-menu-target')).toBe(true);

		await choose('Remove');

		expect(pillsOf(row)).toEqual(['A', 'C']);
		expect(pill.classList.contains('is-menu-target')).toBe(false);
	});

	it('opens the menu of the value the caret touches by its key, and the menu of the box while text is typed', async () => {
		const { input } = await renderRow();

		await runCommand('openMenu', input);
		await expect.poll(menuItems).toContain('Remove Backspace');

		await userEvent.keyboard('{Escape}');
		await userEvent.keyboard('x');
		await runCommand('openMenu', input);

		await expect.poll(menuItems).toEqual(['Insert Resource', 'Insert Blank Node', 'Paste Ctrl+V']);
	});

	it('pastes the values on the clipboard after the value whose menu was opened', async () => {
		const { row } = await renderRow([{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}D`) }]);

		await userEvent.click(pillOf(row, 'A'), { button: 'right' });
		await expect.poll(menuItems).toContain('Paste Ctrl+V');
		await choose('Paste');

		await expect.poll(() => pillsOf(row).length).toBe(4);

		expect(pillsOf(row)[0]).toBe('A');
		expect(pillsOf(row).slice(2)).toEqual(['B', 'C']);
	});
});
