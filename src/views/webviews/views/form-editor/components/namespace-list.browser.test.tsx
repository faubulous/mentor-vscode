import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, cleanup, render, screen } from '@testing-library/react';
import { EditOperation } from '@src/services/editing/edit-operation';
import { EditProblem } from '@src/services/editing/edit-problem';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { IEditingController } from '../state/editing-controller.interface';
import { EditWriter } from '../state/edit-writer';
import { focusFirstNamespace, NamespaceList } from './namespace-list';

const NAMESPACES = [
	{ prefix: 'skos', iri: 'http://www.w3.org/2004/02/skos/core#' },
	{ prefix: 'ex', iri: 'http://example.org/' },
	{ prefix: '', iri: 'http://example.org/base#' }
];

/**
 * An editing controller that records the operations of each write and answers it with a problem,
 * where one is given, or as written.
 */
interface RecordingController extends IEditingController {
	/**
	 * The operations of the writes, in order.
	 */
	written: EditOperation[][];

	/**
	 * The problem the next write is refused with.
	 */
	refuseWith?: EditProblem;
}

/**
 * Create a controller that records the writes.
 * @returns The controller.
 */
function createController(): RecordingController {
	const controller: RecordingController = {
		written: [],
		requestWrite: (writer: EditWriter) => {
			controller.written.push(writer.takeEdit() ?? []);
			writer.settle(controller.refuseWith ? { ok: false, problem: controller.refuseWith, version: 1 } : { ok: true, version: 2 });
		},
		flush: vi.fn(),
		addResourceDraft: () => () => undefined,
		isResourceDraft: () => false
	};

	return controller;
}

/**
 * Render the list after a selected tab, in the scroll container of the form, once its fields
 * rendered.
 * @param editing Writes the changes; the list only reads without it.
 * @returns The panel the list is shown in.
 */
async function renderList(editing?: IEditingController): Promise<HTMLElement> {
	render(
		<div className="form-editor-scroll" style={{ width: 800 }}>
			<header className="document-header">
				<button type="button" className="view-tab" role="tab" aria-selected="true">Namespaces</button>
			</header>
			<div data-testid="panel">
				<NamespaceList namespaces={NAMESPACES} editing={editing} version={1} />
			</div>
		</div>
	);

	await Promise.all(Array.from(document.querySelectorAll('vscode-textfield'), field => (field as unknown as { updateComplete: Promise<unknown> }).updateComplete));

	return screen.getByTestId('panel');
}

/**
 * The button removing the prefix of a row.
 * @param index The place of the row.
 * @returns The button.
 */
function removeButtonOf(index: number): HTMLElement {
	return fieldsOf(index)[1].querySelector<HTMLElement>('vscode-icon[title="Remove"]')!;
}

/**
 * The fields of a row of the list.
 * @param index The place of the row; the row adding a prefix comes after the last.
 * @returns The prefix and the IRI field.
 */
function fieldsOf(index: number): HTMLInputElement[] {
	return Array.from(document.querySelectorAll('.object-list-item')[index].querySelectorAll<HTMLInputElement>('.namespace-cell'));
}

/**
 * Put the caret at the end of a field, as a click into it does.
 * @param field The field.
 */
async function focusField(field: HTMLElement): Promise<void> {
	await act(async () => field.focus());
	await userEvent.keyboard('{End}');
}

afterEach(() => {
	cleanup();
});

describe('NamespaceList', () => {
	it('lists the prefixes in the order given, each with its IRI, the empty prefix named by its placeholder', async () => {
		await renderList(createController());

		expect([0, 1, 2].map(index => fieldsOf(index).map(field => field.value))).toEqual([
			['skos', 'http://www.w3.org/2004/02/skos/core#'],
			['ex', 'http://example.org/'],
			['', 'http://example.org/base#']
		]);
		expect(fieldsOf(2)[0].placeholder).toBe('empty prefix');
		expect(fieldsOf(3).map(field => field.value)).toEqual(['', '']);
	});

	it('renames a prefix by Enter, and declares its namespace anew when the focus leaves the IRI', async () => {
		const editing = createController();

		await renderList(editing);

		await focusField(fieldsOf(1)[0]);
		await userEvent.keyboard('ample:{Enter}');
		await focusField(fieldsOf(0)[1]);
		await userEvent.keyboard('x');
		await act(async () => fieldsOf(0)[0].focus());

		expect(editing.written).toEqual([
			[{ op: 'renamePrefix', prefix: 'ex', newPrefix: 'example' }],
			[{ op: 'setNamespace', prefix: 'skos', namespace: 'http://www.w3.org/2004/02/skos/core#x' }]
		]);
	});

	it('brings the value back by Escape, without writing', async () => {
		const editing = createController();

		await renderList(editing);

		await focusField(fieldsOf(1)[0]);
		await userEvent.keyboard('x{Escape}');
		await act(async () => fieldsOf(1)[1].focus());

		expect(fieldsOf(1)[0].value).toBe('ex');
		expect(editing.written).toEqual([]);
	});

	it('removes a prefix by the button at the end of its row', async () => {
		const editing = createController();

		await renderList(editing);

		await act(async () => removeButtonOf(1).click());

		expect(editing.written).toEqual([[{ op: 'removePrefix', prefix: 'ex' }]]);
	});

	it('declares a new prefix once its row has an IRI and the focus leaves it or Enter is pressed', async () => {
		const editing = createController();

		await renderList(editing);

		await focusField(fieldsOf(3)[0]);
		await userEvent.keyboard('dct');
		await act(async () => fieldsOf(3)[1].focus());

		expect(editing.written).toEqual([]);

		await userEvent.keyboard('http://purl.org/dc/terms/{Enter}');

		expect(editing.written).toEqual([[{ op: 'declarePrefix', prefix: 'dct', namespace: 'http://purl.org/dc/terms/' }]]);
	});

	it('moves the declaration of a prefix by dragging its row by the handle', async () => {
		const editing = createController();

		await renderList(editing);

		const rows = document.querySelectorAll<HTMLElement>('.object-list-item');
		const handle = rows[0].querySelector<HTMLElement>('.drag-handle')!;
		const dataTransfer = new DataTransfer();
		const below = rows[2].getBoundingClientRect().bottom - 2;

		await act(async () => {
			handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
			rows[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
		});
		await act(async () => {
			rows[2].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer, clientY: below }));
		});
		await act(async () => {
			rows[2].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer, clientY: below }));
		});

		expect(editing.written).toEqual([[{ op: 'movePrefix', prefix: 'skos', target: '', placement: 'after' }]]);
	});

	it('shows why the document refused a change under the row, keeping the typed text', async () => {
		const editing = createController();

		editing.refuseWith = { kind: 'prefixInUse', prefix: 'ex' };
		await renderList(editing);

		await act(async () => removeButtonOf(1).click());

		const entry = document.querySelectorAll('.object-list-entry')[1];

		expect(entry.querySelector('[role="alert"]')?.textContent).toContain("Names in the document are written with 'ex:'.");

		editing.refuseWith = { kind: 'prefixTaken', prefix: 'skos' };

		await focusField(fieldsOf(2)[0]);
		await userEvent.keyboard('skos{Enter}');

		expect(document.querySelectorAll('.object-list-entry')[2].querySelector('[role="alert"]')?.textContent).toContain("'skos'");
		expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
		expect(fieldsOf(2)[0].value).toBe('skos');
	});

	it('only reads without a controller: no handles, no remove buttons and no row adding a prefix', async () => {
		await renderList();

		expect(document.querySelectorAll('.drag-handle, vscode-icon[title="Remove"]')).toHaveLength(0);
		expect(document.querySelectorAll('.object-list-item')).toHaveLength(3);
		expect(fieldsOf(0)[0].readOnly ?? (fieldsOf(0)[0] as unknown as { readonly: boolean }).readonly).toBe(true);
	});

	it('takes the focus into its first field, and moves it from row to row by Ctrl+↑ and Ctrl+↓ and from field to field by Ctrl+← and Ctrl+→', async () => {
		const panel = await renderList(createController());

		expect(focusFirstNamespace(panel)).toBe(true);
		expect(document.activeElement).toBe(fieldsOf(0)[0]);

		await runCommand('focusNextCell');
		expect(document.activeElement).toBe(fieldsOf(0)[1]);

		await runCommand('focusNextRow');
		await runCommand('focusNextRow');
		await runCommand('focusNextRow');
		expect(document.activeElement).toBe(fieldsOf(3)[1]);

		expect(await runCommand('focusNextRow')).toBe(true);
		expect(document.activeElement).toBe(fieldsOf(3)[1]);

		await runCommand('focusPreviousCell');
		await runCommand('focusPreviousRow');
		expect(document.activeElement).toBe(fieldsOf(2)[0]);
	});

	it('goes back to the selected tab by Ctrl+↑ from its first row', async () => {
		await renderList(createController());
		await act(async () => fieldsOf(0)[1].focus());

		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Namespaces' }));
	});

	it('tells where a document that only reads declares no prefixes', () => {
		render(<NamespaceList namespaces={[]} version={1} />);

		expect(screen.getByText('The document declares no prefixes.')).toBeTruthy();
	});
});
