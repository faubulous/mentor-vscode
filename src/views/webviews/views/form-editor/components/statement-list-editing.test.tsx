// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, createEvent, fireEvent, screen, within } from '@testing-library/react';
import { RDFS, XSD } from '@faubulous/mentor-rdf';
import { createEditingHostStub, EditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createListView, createLiteralView, createProperty, createSampleCardBody, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { pressKeys, renderWebview, runCommand, typeInto } from '@src/utilities/mocks/webview-test-utils';
import { PredicateData, ResourceCardBodyData } from '../form-editor-model';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { getCommentEditingLabel } from './comment-field';
import { StatementList } from './statement-list';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

vi.mock('@src/views/webviews/views/form-editor/components/markdown-editor', () => import('@src/utilities/mocks/markdown-editor-stub'));


const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * The statements the tests edit: a type, a label and a subclass statement, each value anchored.
 */
const SAMPLE = withAnchors(createSampleCardBody());

/**
 * Render the statements about a resource, written through a controller over a recording host.
 */
function renderList(cardBody: ResourceCardBodyData = SAMPLE) {
	const host = createEditingHostStub();
	const editing = new EditingController(host);
	const dataService = createResourceDataServiceStub([cardBody]);
	const ui = (current: ResourceCardBodyData, stale = false) => (
		<FormEditorContext.Provider value={{ readOnly: false, editing, namespaces: NAMESPACES, languageTags: {}, resources: [] } satisfies FormEditorContextValue}>
			<StatementList cardBody={current} stale={stale} dataService={dataService} depth={0} visited={[current.subject]} />
		</FormEditorContext.Provider>
	);
	const result = renderWebview(ui(cardBody));

	/**
	 * Deliver the statements as the host does after an edit: for the next version, or stale.
	 */
	const deliver = async (next: ResourceCardBodyData, options: { stale?: boolean; version?: number } = {}) => {
		dataService.version = options.version ?? dataService.version;
		await act(async () => result.rerender(ui(next, options.stale ?? false)));
	};

	return { ...result, host, deliver };
}

/**
 * The rows of the properties of the list, in order, without the types that lead them.
 */
function rows(): HTMLElement[] {
	return Array.from(document.querySelectorAll<HTMLElement>('.statement-list > .statement-line:not(.is-types-row)'));
}

/**
 * The types that lead the rows of the list.
 */
function types(): HTMLElement {
	return document.querySelector<HTMLElement>('.statement-line.is-types-row')!;
}

/**
 * The labels of the rows, in order.
 */
function rowLabels(): (string | null)[] {
	return rows().map(row => row.getAttribute('aria-label'));
}

/**
 * Move the focus out of a row, as tabbing away from it does.
 */
async function leave(row: HTMLElement): Promise<void> {
	await act(async () => {
		fireEvent.focusOut(row.querySelector('vscode-textfield')!, { relatedTarget: null });
	});
}

/**
 * Settle the oldest edit with the host, as applied unless told otherwise.
 */
async function settle(host: EditingHostStub, outcome?: Parameters<EditingHostStub['settle']>[0]): Promise<void> {
	await act(async () => host.settle(outcome));
}

/**
 * The sample with the values of one of its properties replaced, as the host delivers it after an
 * edit of that property.
 */
function withValues(index: number, values: PredicateData['values']): ResourceCardBodyData {
	return { ...SAMPLE, predicates: SAMPLE.predicates.map((property, position) => position === index ? { ...property, values } : property) };
}

/**
 * Open an empty row for a new statement from the Add property row that ends the card, by the key of
 * an insert.
 */
async function addProperty(): Promise<void> {
	await runCommand('insertPropertyBelow', screen.getByLabelText('Add property'));
}

/**
 * Put the focus into the text of a literal of a row.
 * @param row The row.
 * @returns The text.
 */
async function focusLiteral(row: HTMLElement): Promise<HTMLElement> {
	const field = within(row).getByLabelText('Value 1');

	await act(async () => field.focus());

	return field;
}

/**
 * Type a predicate into the Add property row, which opens a row for a new statement with it, type
 * a value into that row and leave it.
 */
async function typeNewStatement(predicate: string, value: string): Promise<void> {
	await act(async () => typeInto(screen.getByLabelText('Add property'), predicate));

	const row = rows()[rows().length - 1];

	fireEvent.focusOut(within(row).getByLabelText('Predicate'), { relatedTarget: within(row).getByLabelText('New value') });
	typeInto(within(row).getByLabelText('New value'), value);
	await leave(row);
}

describe('StatementList, edited', () => {
	it('shows each statement as fields, ended by the Add property row', () => {
		renderList();

		expect(rowLabels()).toEqual(['rdfs:label', 'rdfs:subClassOf']);
		expect(screen.getByLabelText('Add property').closest('.add-property-row')).not.toBeNull();
		expect((screen.getByLabelText('Add property') as HTMLInputElement).value).toBe('');
		expect((within(rows()[0]).getByLabelText('Value 1') as HTMLInputElement).value).toBe('Tree');
		expect(within(rows()[0]).getByText('en', { selector: '.literal-field-annotation' })).toBeTruthy();
		expect(within(rows()[0]).getByRole('button', { name: 'en' }).classList.contains('statement-predicate-annotation')).toBe(true);
		expect(within(types()).getByText('Class').closest('.resource-value')).not.toBeNull();
		// The predicate of an edited row tells its card in the tooltip, as that of a row that only reads, and has no title of its own.
		expect(rows()[0].querySelector('.statement-predicate')?.getAttribute('data-tooltip-iri')).toBe(RDFS.label);
		expect(within(rows()[0]).getByLabelText('Predicate').getAttribute('title')).toBeNull();
	});

	it('writes an edited literal as a new term among the written values, from the version of the data', async () => {
		const { host } = renderList();

		typeInto(within(rows()[0]).getByLabelText('Value 1'), 'Oak');
		await leave(rows()[0]);

		expect(host.submitted).toEqual([{
			operations: [{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'term', term: RdfDataFactory.literal('Oak', 'en') }] }],
			baseVersion: 1
		}]);
	});

	it('writes nothing when a row is left as it was', async () => {
		const { host } = renderList();

		typeInto(within(rows()[0]).getByLabelText('Value 1'), 'Oak');
		typeInto(within(rows()[0]).getByLabelText('Value 1'), 'Tree');
		await leave(rows()[0]);

		expect(host.submitted).toEqual([]);
	});

	it('moves the selected values one place by Alt and an arrow, writes the new order and keeps them selected', async () => {
		const { host } = renderList(withAnchors(createTestCardBody([createProperty('rdfs:subClassOf', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B'), createIriView('ex:C', 'C')])])));
		const field = within(rows()[0]).getByLabelText('New value');

		await act(async () => field.focus());
		await pressKeys(field, { key: 'ArrowLeft', shiftKey: true }, { key: 'ArrowLeft', altKey: true });

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: 110 }, { kind: 'existing', anchor: 130 }, { kind: 'existing', anchor: 120 }] }]);
		expect(rows()[0].querySelector('.is-selected')?.textContent).toBe('C');
	});

	it('moves a selected pill dragged to another place among the pills, and shows where it is dropped', async () => {
		const { host } = renderList(withAnchors(createTestCardBody([createProperty('rdfs:subClassOf', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B'), createIriView('ex:C', 'C')])])));
		const wrapperOf = (label: string) => within(rows()[0]).getByText(label).closest<HTMLElement>('[data-value-index]')!;
		const dataTransfer = { effectAllowed: '', dropEffect: '', setData: () => undefined };
		const field = within(rows()[0]).getByLabelText('New value');

		// Only the selection is dragged, as selected text is.
		expect(wrapperOf('A').getAttribute('draggable')).toBe('false');

		await act(async () => field.focus());
		await pressKeys(field, { key: 'ArrowLeft' }, { key: 'ArrowLeft' }, { key: 'ArrowLeft', shiftKey: true });

		expect(wrapperOf('A').getAttribute('draggable')).toBe('true');

		fireEvent.dragStart(wrapperOf('A'), { dataTransfer });
		// Without a pointer position in jsdom, the drop goes into the gap before the pill under it.
		fireEvent.dragOver(wrapperOf('C'), { dataTransfer });

		expect(wrapperOf('C').classList.contains('is-drop-before')).toBe(true);

		await act(async () => {
			fireEvent.drop(wrapperOf('C'), { dataTransfer });
		});

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'existing', anchor: 120 }, { kind: 'existing', anchor: 110 }, { kind: 'existing', anchor: 130 }] }]);
		expect(rows()[0].querySelector('.is-drop-before, .is-drop-after')).toBeNull();
	});

	it('adds a typed resource and removes a pill', async () => {
		const { host } = renderList();
		const row = rows()[1];
		const field = within(row).getByLabelText('New value');

		typeInto(field, 'ex:Plant');
		// The new value goes after the others, the caret after it, and Backspace removes the value before the caret.
		await pressKeys(field, 'Enter', 'ArrowLeft', 'Backspace');
		await leave(row);

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`) }] }]);
	});

	it('shows why a typed value is no term and keeps it', async () => {
		const { host } = renderList();
		const row = rows()[1];
		const field = within(row).getByLabelText('New value') as HTMLInputElement;

		typeInto(field, 'foo:Plant');
		fireEvent.keyDown(field, { key: 'Enter' });

		expect(within(row).getByRole('alert').textContent).toMatch(/'foo' is not declared/);

		await leave(row);

		expect(field.value).toBe('foo:Plant');
		expect(host.submitted).toEqual([]);
	});

	it('shows why a number does not fit its datatype under it, and puts the stored value back when the row is left', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:count', [{ term: RdfDataFactory.literal('42', RdfDataFactory.namedNode(XSD.integer)), editable: true }])]));
		const { host } = renderList(cardBody);
		const field = within(rows()[0]).getByLabelText('Value 1') as HTMLInputElement;

		typeInto(field, '4.5');

		expect(within(rows()[0]).getByText('Not a valid integer — expected 42', { selector: '.literal-field-problem' })).toBeTruthy();
		expect(field.closest('.literal-field')?.classList.contains('is-problem')).toBe(true);
		expect(field.getAttribute('aria-invalid')).toBe('true');

		await runCommand('insertPropertyBelow', field);
		await leave(rows()[0]);

		expect(host.submitted).toEqual([]);
		expect(field.value).toBe('42');
	});

	it('suggests the datatype a focused plain string looks like a value of, and gives it the datatype only once Tab accepts it', async () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:planted', [{ term: RdfDataFactory.literal('2024-02-29'), editable: true }])]));
		const { host } = renderList(cardBody);
		const field = within(rows()[0]).getByLabelText('Value 1') as HTMLTextAreaElement;

		expect(within(rows()[0]).queryByRole('button', { name: 'Suggested datatype date, accept' })).toBeNull();

		fireEvent.focus(field);

		expect(within(rows()[0]).getByRole('button', { name: 'Suggested datatype date, accept' }).textContent).toBe('date?');

		fireEvent.keyDown(field, { key: 'Tab' });

		expect(within(rows()[0]).queryByRole('button', { name: 'Suggested datatype date, accept' })).toBeNull();
		expect(within(rows()[0]).getByRole('button', { name: 'Datatype date, change' })).toBeTruthy();

		await leave(rows()[0]);

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{
			op: 'setValues',
			subject: TEST_SUBJECT,
			predicate: `${EXAMPLE_NAMESPACE}planted`,
			values: [{ kind: 'term', term: RdfDataFactory.literal('2024-02-29', RdfDataFactory.namedNode(XSD.date)) }]
		}]);
	});

	it('suggests no datatype for a plain string that only looks like one, nor for a literal with a language', () => {
		const cardBody = withAnchors(createTestCardBody([createProperty('ex:note', [
			{ term: RdfDataFactory.literal('2023-02-29'), editable: true },
			{ term: RdfDataFactory.literal('42', 'en'), editable: true }
		])]));

		renderList(cardBody);

		for (const label of ['Value 1', 'Value 2']) {
			fireEvent.focus(within(rows()[0]).getByLabelText(label));
		}

		expect(document.querySelector('.literal-field-annotation.is-suggestion')).toBeNull();
	});

	it('writes a new predicate as soon as its field is left', () => {
		const { host } = renderList();
		const row = rows()[0];
		const predicate = within(row).getByLabelText('Predicate');

		fireEvent.focus(predicate);
		typeInto(predicate, 'rdfs:comment');
		fireEvent.focusOut(predicate, { relatedTarget: within(row).getByLabelText('New value') });

		expect(host.submitted.map(edit => edit.operations[0])).toEqual([{ op: 'setPredicate', subject: TEST_SUBJECT, predicate: RDFS.label, newPredicate: RDFS.comment }]);
	});

	it('keeps the row of a renamed predicate, and its element, when the property arrives under the new name', async () => {
		const { host, deliver } = renderList();
		const row = rows()[0];
		const predicate = within(row).getByLabelText('Predicate');

		fireEvent.focus(predicate);
		typeInto(predicate, 'rdfs:comment');
		fireEvent.focusOut(predicate, { relatedTarget: within(row).getByLabelText('New value') });
		await settle(host);

		const renamed: PredicateData = { ...SAMPLE.predicates[1], predicate: { term: RdfDataFactory.namedNode(RDFS.comment), prefixedName: 'rdfs:comment', editable: true } };

		await deliver({ ...SAMPLE, predicates: [SAMPLE.predicates[0], renamed, SAMPLE.predicates[2]] }, { version: 2 });

		expect(rows()[0]).toBe(row);
		expect(row.getAttribute('aria-label')).toBe('rdfs:comment');
	});

	it('goes on to the field of a new value with Escape in a value, and gives up what was typed with Escape there', async () => {
		const { host } = renderList();
		const field = within(rows()[0]).getByLabelText('Value 1') as HTMLInputElement;

		typeInto(field, 'Oak');
		fireEvent.keyDown(field, { key: 'Escape' });

		expect(field.value).toBe('Oak');

		fireEvent.keyDown(within(rows()[0]).getByLabelText('New value'), { key: 'Escape' });
		await leave(rows()[0]);

		expect(field.value).toBe('Tree');
		expect(host.submitted).toEqual([]);
	});

	it('opens a row for a new statement with Add property, and closes it when it is left empty', async () => {
		renderList();

		await addProperty();

		const row = rows()[2];

		expect(row.getAttribute('aria-label')).toBe('New statement');

		await leave(row);

		expect(rowLabels()).toEqual(['rdfs:label', 'rdfs:subClassOf']);
	});

	it('opens a row for a new statement above a row, and writes it before that predicate', async () => {
		const { host } = renderList();

		await runCommand('insertPropertyAbove', within(rows()[0]).getByLabelText('Value 1'));

		expect(rowLabels()).toEqual(['New statement', 'rdfs:label', 'rdfs:subClassOf']);

		const row = rows()[0];

		typeInto(within(row).getByLabelText('Predicate'), 'rdfs:comment');
		fireEvent.focusOut(within(row).getByLabelText('Predicate'), { relatedTarget: within(row).getByLabelText('New value') });
		typeInto(within(row).getByLabelText('New value'), 'A tree');
		await leave(row);

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.comment, values: [{ kind: 'term', term: RdfDataFactory.literal('A tree') }], position: { target: RDFS.label, placement: 'before' } }]);
	});

	it('turns a row for a new statement into the comment of the row under it when # is typed first into its predicate', async () => {
		renderList();

		await runCommand('insertPropertyAbove', within(rows()[0]).getByLabelText('Value 1'));
		await act(async () => {
			fireEvent.keyDown(within(rows()[0]).getByLabelText('Predicate'), { key: '#' });
		});

		const field = screen.getByLabelText(getCommentEditingLabel('Comment on the property'));

		expect(document.activeElement).toBe(field);
		expect(field.closest('.statement-line')?.getAttribute('aria-label')).toBe('rdfs:label');
	});

	it('opens the comment above a row, and the comment at the end of the card from a new last row turned into a comment', async () => {
		const { host } = renderList();

		await runCommand('insertCommentAbove', within(rows()[0]).getByLabelText('Predicate'));

		expect(screen.getByLabelText(getCommentEditingLabel('Comment on the property')).closest('.statement-line')?.getAttribute('aria-label')).toBe('rdfs:label');

		await act(async () => fireEvent.blur(screen.getByLabelText(getCommentEditingLabel('Comment on the property'))));
		await addProperty();
		await act(async () => {
			fireEvent.keyDown(within(rows()[2]).getByLabelText('Predicate'), { key: '#' });
		});

		const end = screen.getByLabelText(getCommentEditingLabel('Comment at the end'));

		await act(async () => {
			fireEvent.change(end, { target: { value: 'the end' } });
			fireEvent.blur(end);
		});

		expect(host.submitted[0].operations).toEqual([{ op: 'setComment', at: { kind: 'end', subject: TEST_SUBJECT }, lines: ['the end'] }]);
	});

	it('writes a new statement typed into its row, and keeps the row editable until the host shows it', async () => {
		const { host, deliver } = renderList();

		await typeNewStatement('rdfs:comment', 'A tree');

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.comment, values: [{ kind: 'term', term: RdfDataFactory.literal('A tree') }] }]);
		expect(rowLabels()).toEqual(['rdfs:label', 'rdfs:subClassOf', 'New statement']);

		const submitted = rows()[2];

		expect(submitted.classList.contains('is-editable')).toBe(true);

		await settle(host);
		await deliver({ ...SAMPLE, predicates: [...SAMPLE.predicates, { predicate: { term: RdfDataFactory.namedNode(RDFS.comment), prefixedName: 'rdfs:comment', editable: true }, values: [{ ...createLiteralView('A tree'), anchor: 900 }] }] }, { version: 2 });

		expect(rowLabels()).toEqual(['rdfs:label', 'rdfs:subClassOf', 'rdfs:comment']);
		expect(rows()[2]).toBe(submitted);
	});

	it('adds a new statement of a predicate the card shows to the values of that predicate', async () => {
		const { host } = renderList();

		await typeNewStatement('rdfs:label', 'Baum');

		expect(host.submitted[0].operations).toEqual([{
			op: 'setValues',
			subject: TEST_SUBJECT,
			predicate: RDFS.label,
			values: [{ kind: 'existing', anchor: SAMPLE.predicates[1].values[0].anchor }, { kind: 'term', term: RdfDataFactory.literal('Baum') }]
		}]);
		expect(rowLabels()).toEqual(['rdfs:label', 'rdfs:subClassOf']);
	});

	it('keeps a refused new statement editable, with the reason shown under it', async () => {
		const { host } = renderList();

		await typeNewStatement('rdfs:comment', 'A tree');
		await settle(host, { ok: false, problem: { kind: 'invalidIri', iri: 'ex: tree' }, version: 1 });

		const refused = rows()[2];

		expect(refused.classList.contains('is-editable')).toBe(true);
		expect(within(refused).getByRole('alert').textContent).toContain("'ex: tree' is not a valid IRI.");
		expect((within(refused).getByLabelText('Value 1') as HTMLInputElement).value).toBe('A tree');

		fireEvent.click(within(refused).getByLabelText('Dismiss'));

		expect(within(refused).queryByRole('alert')).toBeNull();
	});

	it('holds a second change back until the first one arrives, then writes it against the new anchors', async () => {
		const { host, deliver } = renderList();

		typeInto(within(rows()[0]).getByLabelText('Value 1'), 'Oak');
		await leave(rows()[0]);
		typeInto(within(rows()[0]).getByLabelText('Value 1'), 'Elm');
		await leave(rows()[0]);

		expect(host.submitted).toHaveLength(1);

		await settle(host);

		expect(host.submitted).toHaveLength(1);

		await deliver(withValues(1, [{ ...createLiteralView('Oak', 'en'), anchor: 500 }]), { version: 2 });

		expect(host.submitted).toHaveLength(2);
		expect(host.submitted[1]).toEqual({
			operations: [{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'term', term: RdfDataFactory.literal('Elm', 'en') }] }],
			baseVersion: 2
		});
	});

	it('holds the change of another row back until the first edit arrives, so it is built from the new version', async () => {
		const { host, deliver } = renderList();

		typeInto(within(rows()[0]).getByLabelText('Value 1'), 'Oak');
		await leave(rows()[0]);
		typeInto(within(rows()[1]).getByLabelText('New value'), 'ex:Plant');
		await leave(rows()[1]);

		expect(host.submitted).toHaveLength(1);

		await settle(host);
		await deliver(withValues(1, [{ ...createLiteralView('Oak', 'en'), anchor: 500 }]), { stale: true, version: 2 });

		expect(host.submitted).toHaveLength(1);

		await deliver(withValues(1, [{ ...createLiteralView('Oak', 'en'), anchor: 500 }]), { version: 2 });

		expect(host.submitted[1].baseVersion).toBe(2);
		expect(host.submitted[1].operations[0]).toMatchObject({ op: 'setValues', predicate: RDFS.subClassOf });
	});

	it('keeps what is typed in a row when a property is inserted before it', async () => {
		const { deliver } = renderList();
		const field = within(rows()[0]).getByLabelText('Value 1') as HTMLInputElement;

		typeInto(field, 'Oak');
		await deliver({ ...SAMPLE, predicates: [createProperty('ex:first', [{ ...createIriView('ex:A', 'A'), anchor: 5 }]), ...SAMPLE.predicates] }, { version: 2 });

		expect(rowLabels()).toEqual(['ex:first', 'rdfs:label', 'rdfs:subClassOf']);
		expect((within(rows()[1]).getByLabelText('Value 1') as HTMLInputElement).value).toBe('Oak');
	});

	it('writes nothing while the data is stale, and writes once it is current', async () => {
		const { host, deliver } = renderList();

		await deliver(SAMPLE, { stale: true });
		typeInto(within(rows()[0]).getByLabelText('Value 1'), 'Oak');
		await leave(rows()[0]);

		expect(host.submitted).toHaveLength(0);

		await deliver({ ...SAMPLE });

		expect(host.submitted).toHaveLength(1);
	});

	it('reads the rows whose values cannot all be kept by their place', () => {
		const cardBody = createTestCardBody([createProperty('ex:p', [createIriView('ex:A', 'A')])]);

		renderList(cardBody);

		expect(rows()[0].classList.contains('is-editable')).toBe(false);
		expect(rowLabels()).toEqual(['ex:p']);
		expect(screen.getByLabelText('Add property')).toBeTruthy();
	});

	it('refuses a new statement of a predicate whose row only reads, rather than replacing its values', async () => {
		const cardBody = createTestCardBody([createProperty('ex:p', [createIriView('ex:A', 'A')])]);
		const { host } = renderList(cardBody);

		await typeNewStatement('ex:p', 'ex:B');

		expect(host.submitted).toEqual([]);
		expect(within(rows()[1]).getByRole('alert').textContent).toMatch(/cannot edit/);
	});
});

describe('StatementList, moving rows', () => {
	/**
	 * A data transfer as jsdom lacks one: it takes what a drag sets and ignores it.
	 */
	const dataTransfer = { effectAllowed: '', dropEffect: '', setData: () => undefined, setDragImage: () => undefined };

	/**
	 * The handle of a row.
	 */
	function gripOf(row: HTMLElement): HTMLElement {
		return within(row).getByRole('button', { name: /: actions/ });
	}

	/**
	 * Press a key on the handle of a row.
	 */
	async function pressOnGrip(row: HTMLElement, key: string): Promise<void> {
		await act(async () => {
			fireEvent.keyDown(gripOf(row), { key });
		});
	}

	it('moves a row one place up or down by the arrows on its grip, and nowhere past the ends', async () => {
		const up = renderList();

		await pressOnGrip(rows()[1], 'ArrowUp');

		expect(up.host.submitted[0].operations).toEqual([{ op: 'moveProperty', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, target: RDFS.label, placement: 'before' }]);

		up.unmount();

		const down = renderList();

		await pressOnGrip(rows()[0], 'ArrowDown');
		await pressOnGrip(rows()[0], 'ArrowUp');

		expect(down.host.submitted.map(request => request.operations)).toEqual([[{ op: 'moveProperty', subject: TEST_SUBJECT, predicate: RDFS.label, target: RDFS.subClassOf, placement: 'after' }]]);
	});

	it('gives the focus back to the grip once the moved row stands in its new place', async () => {
		const { host, deliver } = renderList();

		gripOf(rows()[1]).focus();
		await pressOnGrip(rows()[1], 'ArrowUp');
		await settle(host);
		await deliver({ ...SAMPLE, predicates: [SAMPLE.predicates[0], SAMPLE.predicates[2], SAMPLE.predicates[1]] }, { version: 2 });

		expect(rowLabels()).toEqual(['rdfs:subClassOf', 'rdfs:label']);
		expect(document.activeElement).toBe(gripOf(rows()[0]));
	});

	it('drops a dragged row into the gap nearest the pointer, marks the place, and writes nothing for a drop where it stands', async () => {
		const { host } = renderList();
		const setDragImage = vi.fn();
		const list = document.querySelector<HTMLElement>('.statement-list')!;

		fireEvent.dragStart(gripOf(rows()[0]), { dataTransfer: { ...dataTransfer, setDragImage } });

		// Nothing follows the pointer: the image of the drag is an empty element.
		expect(setDragImage).toHaveBeenCalledWith(expect.any(HTMLElement), 0, 0);
		expect((setDragImage.mock.calls[0][0] as HTMLElement).childNodes.length).toBe(0);

		// Without a layout in jsdom, every height falls into the gap before the first row, where the first row stands.
		fireEvent.dragOver(rows()[1], { dataTransfer });

		expect(document.querySelector('.is-drop-before, .is-drop-after')).toBeNull();

		fireEvent.dragEnd(gripOf(rows()[0]), { dataTransfer });
		fireEvent.dragStart(gripOf(rows()[1]), { dataTransfer });
		fireEvent.dragOver(rows()[0], { dataTransfer });

		expect(rows()[0].classList.contains('is-drop-before')).toBe(true);

		fireEvent.dragLeave(list, { dataTransfer, relatedTarget: document.body });

		expect(rows()[0].classList.contains('is-drop-before')).toBe(false);

		fireEvent.dragOver(rows()[0], { dataTransfer });
		await act(async () => {
			fireEvent.drop(rows()[0], { dataTransfer });
		});

		expect(host.submitted[0].operations).toEqual([{ op: 'moveProperty', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, target: RDFS.label, placement: 'before' }]);
		expect(document.querySelector('.is-drop-before, .is-drop-after')).toBeNull();
	});

	it('drops a dragged row where the drop line shows, though the drop event reports another position, as in a webview', async () => {
		const { host } = renderList();

		// The rows stand one under the other, each as high as a line.
		rows().forEach((row, index) => {
			row.getBoundingClientRect = () => ({ top: index * 30, height: 30 }) as DOMRect;
		});

		const at = (event: Event, clientY: number): Event => Object.defineProperty(event, 'clientY', { value: clientY });

		fireEvent.dragStart(gripOf(rows()[1]), { dataTransfer });
		fireEvent(rows()[0], at(createEvent.dragOver(rows()[0], { dataTransfer }), 5));

		expect(rows()[0].classList.contains('is-drop-before')).toBe(true);

		// The drop event reports a position below the rows, the gap where the dragged row stands.
		await act(async () => {
			fireEvent(rows()[0], at(createEvent.drop(rows()[0], { dataTransfer }), 1000));
		});

		expect(host.submitted[0].operations).toEqual([{ op: 'moveProperty', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, target: RDFS.label, placement: 'before' }]);
	});

	it('shows why the host did not move a row', async () => {
		const { host } = renderList();

		await pressOnGrip(rows()[1], 'ArrowUp');
		await settle(host, { ok: false, problem: { kind: 'separateBlocks' }, version: 1 });

		expect(within(rows()[1]).getByRole('alert').textContent).toMatch(/separate blocks/);
	});

	it('has no handle in a row of a new statement, which has only its ×, nor in the row of the types', async () => {
		renderList();

		await addProperty();

		expect(within(rows()[2]).queryByRole('button', { name: /: actions/ })).toBeNull();
		expect(within(rows()[2]).getByRole('button', { name: 'Remove new statement' })).toBeTruthy();
		expect(rows().slice(0, 2).every(row => within(row).queryByRole('button', { name: /: actions/ }) !== null)).toBe(true);
		expect(within(types()).queryByRole('button', { name: /: actions/ })).toBeNull();
		expect(within(types()).queryByRole('button', { name: /^Remove / })).toBeNull();
	});
});

describe('StatementList, the handle and the × of a row', () => {
	/**
	 * The handle of a row.
	 */
	function handleOf(row: HTMLElement): HTMLElement {
		return within(row).getByRole('button', { name: /: actions/ });
	}

	/**
	 * What the host was asked to write, by its operations.
	 */
	function operationsOf(host: EditingHostStub): unknown[] {
		return host.submitted.map(record => record.operations);
	}

	it('names the handle after the property and what its keys do, and opens the menu of the row with a click', async () => {
		renderList();

		const handle = handleOf(rows()[0]);

		expect(handle.getAttribute('aria-label')).toBe('rdfs:label: actions. Drag or arrow up and down to move, Delete to remove');
		expect(handle.tabIndex).toBe(-1);

		await act(async () => fireEvent.click(handle));

		expect(document.querySelector('.form-menu')?.getAttribute('aria-label')).toBe('Actions for rdfs:label');
		expect(handle.getAttribute('aria-expanded')).toBe('true');

		await act(async () => fireEvent.click(handle));

		expect(document.querySelector('.form-menu')).toBeNull();
	});

	it('removes the property of a row with Delete and Backspace on its handle', async () => {
		const { host } = renderList();

		await pressKeys(handleOf(rows()[0]), { key: 'Delete' });

		expect(operationsOf(host)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [] }]]);
	});

	it('removes the property of a row with its ×, which is no Tab stop and leaves the focus where it is', async () => {
		const { host } = renderList();
		const field = await focusLiteral(rows()[0]);
		const remove = within(rows()[1]).getByRole('button', { name: 'Remove rdfs:subClassOf' });

		expect(remove.tabIndex).toBe(-1);
		expect(fireEvent.mouseDown(remove)).toBe(false);

		await act(async () => fireEvent.click(remove));

		expect(operationsOf(host)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.subClassOf, values: [] }]]);
		expect(document.activeElement).toBe(field);
	});

	it('gives up a row for a new statement with its ×', async () => {
		const { host } = renderList();

		await addProperty();
		await act(async () => fireEvent.click(within(rows()[2]).getByRole('button', { name: 'Remove new statement' })));

		expect(screen.queryByRole('group', { name: 'New statement' })).toBeNull();
		expect(host.submitted).toEqual([]);
	});
});

describe('StatementList, by its commands', () => {
	/**
	 * A card of three rows of literals, whose fields take the focus in jsdom.
	 */
	const LITERALS = withAnchors(createTestCardBody(['rdfs:label', 'rdfs:comment', 'ex:note'].map(predicate => createProperty(predicate, [createLiteralView(`${predicate} text`)]))));


	it('inserts a row below and above a row, written next to it, with the focus in its predicate', async () => {
		const { host } = renderList();

		await runCommand('insertPropertyBelow', rows()[0]);

		expect(rowLabels()).toEqual(['rdfs:label', 'New statement', 'rdfs:subClassOf']);
		expect(document.activeElement?.closest('.statement-line')).toBe(rows()[1]);
		expect(document.activeElement?.closest('.statement-predicate')).not.toBeNull();

		const row = rows()[1];

		typeInto(within(row).getByLabelText('Predicate'), 'rdfs:comment');
		fireEvent.focusOut(within(row).getByLabelText('Predicate'), { relatedTarget: within(row).getByLabelText('New value') });
		typeInto(within(row).getByLabelText('New value'), 'A tree');
		await leave(row);

		expect(host.submitted[0].operations[0]).toMatchObject({ op: 'setValues', predicate: RDFS.comment, position: { target: RDFS.subClassOf, placement: 'before' } });
	});

	it('keeps the key that inserts a row below from the rows in the text of a literal, where it adds a value', async () => {
		renderList();

		expect(await runCommand('insertPropertyBelow', await focusLiteral(rows()[0]))).toBe(true);
		expect(rowLabels()).toEqual(['rdfs:label', 'rdfs:subClassOf']);
	});

	it('inserts a row below the row of the field with the focus by Alt+Enter, from the text of a literal too', async () => {
		renderList();

		expect(await runCommand('insertPropertyAfterField', await focusLiteral(rows()[0]))).toBe(true);
		expect(rowLabels()).toEqual(['rdfs:label', 'New statement', 'rdfs:subClassOf']);
		expect(document.activeElement?.closest('.statement-line')).toBe(rows()[1]);
		expect(document.activeElement?.closest('.statement-predicate')).not.toBeNull();
	});

	it('appends a row by Alt+Enter from the Add property row and from a comment that ends the card', async () => {
		renderList({ ...SAMPLE, endComments: ['the end'] });

		await runCommand('insertPropertyAfterField', screen.getByLabelText('Add property'));

		expect(rowLabels()).toEqual(['rdfs:label', 'rdfs:subClassOf', 'New statement']);

		await act(async () => {
			fireEvent.keyDown(within(rows()[2]).getByLabelText('Predicate'), { key: 'Escape' });
		});
		await runCommand('insertPropertyAfterField', document.querySelector('.statement-end-comment .comment-body'));

		expect(rowLabels()).toEqual(['rdfs:label', 'rdfs:subClassOf', 'New statement']);
	});

	it('gives up a row just inserted on Escape and returns the focus to where it was asked for', async () => {
		const { host } = renderList();
		const field = await focusLiteral(rows()[0]);

		await runCommand('insertPropertyAbove', field);

		expect(rowLabels()).toEqual(['New statement', 'rdfs:label', 'rdfs:subClassOf']);

		await act(async () => {
			fireEvent.keyDown(within(rows()[0]).getByLabelText('Predicate'), { key: 'Escape' });
		});

		expect(rowLabels()).toEqual(['rdfs:label', 'rdfs:subClassOf']);
		expect(document.activeElement).toBe(field);
		expect(host.submitted).toEqual([]);
	});

	it('moves the focus between the rows in the same column, and past the last row to Add property and back', async () => {
		renderList(LITERALS);

		const addProperty = screen.getByLabelText('Add property');

		await runCommand('focusNextRow', await focusLiteral(rows()[1]));

		expect(document.activeElement).toBe(within(rows()[2]).getByLabelText('Value 1'));

		await runCommand('focusNextRow');

		expect(document.activeElement).toBe(addProperty);

		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(within(rows()[2]).getByLabelText('Value 1'));

		await runCommand('renameProperty');
		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(within(rows()[1]).getByLabelText('Predicate'));
	});

	it('appends a row from the Add property row by the key of an insert', async () => {
		renderList();

		await runCommand('insertPropertyBelow', screen.getByLabelText('Add property'));

		expect(rowLabels()).toEqual(['rdfs:label', 'rdfs:subClassOf', 'New statement']);
	});

	it('removes the row the focus is in and moves the focus to the row after it, else to the one before it', async () => {
		const { host } = renderList(LITERALS);
		const [, comment, note] = rows();

		await runCommand('remove', await focusLiteral(comment));

		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.comment, values: [] }]);
		expect(document.activeElement).toBe(within(note).getByLabelText('Value 1'));

		await runCommand('remove', document.activeElement);

		expect(document.activeElement?.closest('.statement-line')).toBe(rows()[0]);
	});

	it('opens the predicate of the row for renaming, and keeps a move of the first row up from its card', async () => {
		renderList();

		const field = await focusLiteral(rows()[0]);

		await runCommand('renameProperty', field);

		expect(document.activeElement).toBe(within(rows()[0]).getByLabelText('Predicate'));
		expect(await runCommand('moveUp', within(rows()[0]).getByLabelText('Predicate'))).toBe(true);
	});

	it('lists the insert, rename, move and removal of a row in the menu of its handle, with their keys', async () => {
		renderList();

		await act(async () => fireEvent.click(within(rows()[0]).getByRole('button', { name: /^rdfs:label: actions/ })));

		const items = Array.from(document.querySelectorAll('.form-menu-item')).map(item => `${item.querySelector('.form-menu-label')?.textContent} ${item.querySelector('.form-menu-key')?.textContent ?? ''}`.trim());

		expect(items).toEqual([
			'Insert property above Ctrl+Shift+Enter',
			'Insert property below Ctrl+Enter',
			'Add comment above Ctrl+/',
			'Rename property F2',
			'Move up Shift+↑',
			'Move down Shift+↓',
			'Remove property Ctrl+Shift+K'
		]);
	});
});

describe('StatementList, editing the items of a list', () => {
	/**
	 * A card with a list of two classes under `ex:intersectionOf`, the list at offset 500.
	 */
	const LIST = createTestCardBody([createProperty('ex:intersectionOf', [createListView(500, [createIriView('ex:Agreement', 'Agreement'), createIriView('ex:Balance', 'Balance')])])]);

	/**
	 * The box of the items of the list.
	 */
	function listBox(): HTMLElement {
		return document.querySelector<HTMLElement>('.list-value-field .resource-values')!;
	}

	/**
	 * The operations of the edits sent, in order.
	 */
	function operationsOf(host: EditingHostStub): unknown[] {
		return host.submitted.map(record => record.operations);
	}

	it('removes the item after the caret by Delete, as there is no remove button, and writes the list at once, its other items kept by their anchor', async () => {
		const { host } = renderList(LIST);

		expect(within(listBox()).queryByLabelText('Remove Agreement')).toBeNull();

		await pressKeys(within(listBox()).getByLabelText('New value'), 'Home', 'Delete');

		expect(operationsOf(host)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${EXAMPLE_NAMESPACE}intersectionOf`, values: [{ kind: 'list', items: [{ kind: 'existing', anchor: 520 }] }] }]]);
	});

	it('adds an item typed into the input of the list after the others', async () => {
		const { host } = renderList(LIST);
		const input = within(listBox()).getByLabelText('New value');

		typeInto(input, 'ex:Account');
		await act(async () => {
			fireEvent.keyDown(input, { key: 'Enter' });
		});

		expect(operationsOf(host)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${EXAMPLE_NAMESPACE}intersectionOf`, values: [{ kind: 'list', items: [{ kind: 'existing', anchor: 510 }, { kind: 'existing', anchor: 520 }, { kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Account`) }] }] }]]);
	});

	it('removes the last item by Backspace in the empty input of the list', async () => {
		const { host } = renderList(LIST);

		await act(async () => {
			fireEvent.keyDown(within(listBox()).getByLabelText('New value'), { key: 'Backspace' });
		});

		expect(operationsOf(host)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${EXAMPLE_NAMESPACE}intersectionOf`, values: [{ kind: 'list', items: [{ kind: 'existing', anchor: 510 }] }] }]]);
	});

	it('selects the item before the caret by Shift and ←, and removes the selection by Backspace', async () => {
		const { host } = renderList(LIST);
		const input = within(listBox()).getByLabelText('New value');

		await pressKeys(input, { key: 'ArrowLeft', shiftKey: true });

		expect(listBox().querySelector('.is-selected')?.textContent).toBe('Balance');

		await pressKeys(input, 'Backspace');

		expect(operationsOf(host)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${EXAMPLE_NAMESPACE}intersectionOf`, values: [{ kind: 'list', items: [{ kind: 'existing', anchor: 510 }] }] }]]);
	});

	it('adds an item into the gap the caret stands in', async () => {
		const { host } = renderList(LIST);
		const input = within(listBox()).getByLabelText('New value');

		await pressKeys(input, 'Home', 'ArrowRight');
		typeInto(input, 'ex:Account');
		await act(async () => {
			fireEvent.keyDown(input, { key: 'Enter' });
		});

		expect(operationsOf(host)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${EXAMPLE_NAMESPACE}intersectionOf`, values: [{ kind: 'list', items: [{ kind: 'existing', anchor: 510 }, { kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Account`) }, { kind: 'existing', anchor: 520 }] }] }]]);
	});

	it('moves the selected item by Alt and an arrow', async () => {
		const { host } = renderList(LIST);

		await pressKeys(within(listBox()).getByLabelText('New value'), 'Home', { key: 'ArrowRight', shiftKey: true }, { key: 'ArrowRight', altKey: true });

		expect(operationsOf(host)).toEqual([[{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${EXAMPLE_NAMESPACE}intersectionOf`, values: [{ kind: 'list', items: [{ kind: 'existing', anchor: 520 }, { kind: 'existing', anchor: 510 }] }] }]]);
	});

	it('marks the items of a list as items, not as values of the row, and gives the list no remove button of its own', () => {
		renderList(LIST);

		expect(document.querySelector('.statement-value-remove')).toBeNull();

		expect(listBox().querySelectorAll('[data-list-item-index]')).toHaveLength(2);
		expect(listBox().querySelector('[data-value-index]')).toBeNull();
	});

	it('reads a list that holds another list as a whole', () => {
		const nested = createTestCardBody([createProperty('ex:p', [createListView(500, [createListView(600, [createIriView('ex:A', 'A')])])])]);

		renderList(nested);

		expect(document.querySelector('.list-value-field')).toBeNull();
	});
});
