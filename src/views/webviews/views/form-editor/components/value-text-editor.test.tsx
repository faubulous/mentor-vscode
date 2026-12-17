// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { ClassExpressionServiceStub } from '@src/utilities/mocks/class-expression-service-stub';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { applyValueText, enterValueText, renderWebview, runCommand, typeValueText } from '@src/utilities/mocks/webview-test-utils';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { DefinitionModifier } from '../form-editor-command';
import { ResourceCardBodyData } from '../form-editor-model';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { getValueTextOf } from './value-text-editable';
import { StatementList } from './statement-list';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * A resource that sees two others also.
 */
const CARD_BODY = withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B')])]));

/**
 * Render the statements of a resource, edited or only read.
 * @param options What the form is rendered with.
 * @returns The recording host, the row of the values, what went to a definition and what was
 * followed out of the editor.
 */
function renderValues(options: { readOnly?: boolean; definitionModifier?: DefinitionModifier; cardBody?: ResourceCardBodyData } = {}) {
	const { readOnly = false, definitionModifier, cardBody = CARD_BODY } = options;
	const host = createEditingHostStub();
	const onGoToDefinition = vi.fn();
	const onOpenExternal = vi.fn();
	const context: FormEditorContextValue = {
		readOnly,
		editing: readOnly ? undefined : new EditingController(host),
		namespaces: NAMESPACES,
		languageTags: {},
		resources: [],
		classExpressions: ClassExpressionServiceStub.of(cardBody),
		definitionModifier,
		onGoToDefinition,
		onOpenExternal
	};

	renderWebview(
		<FormEditorContext.Provider value={context}>
			<StatementList cardBody={cardBody} stale={false} dataService={createResourceDataServiceStub([cardBody])} depth={0} visited={[cardBody.subject]} />
		</FormEditorContext.Provider>
	);

	const row = document.querySelector<HTMLElement>('.statement-line[aria-label="rdfs:seeAlso"]')!;

	return { host, row, onGoToDefinition, onOpenExternal };
}

/**
 * The editor of the values of a row.
 * @param row The row.
 * @returns The editor.
 */
function editorOf(row: HTMLElement): HTMLElement {
	return within(row).getByLabelText('Values');
}

/**
 * Put the caret into the text of an editor.
 * @param editor The editor.
 * @param offset Where the caret goes.
 */
async function putCaret(editor: HTMLElement, offset: number): Promise<void> {
	await act(async () => {
		let passed = 0;

		for (const line of Array.from(editor.querySelectorAll('.value-text-line'))) {
			const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);

			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				const length = node.nodeValue?.length ?? 0;

				if (offset <= passed + length) {
					document.getSelection()?.collapse(node, offset - passed);

					return;
				}

				passed += length;
			}

			passed += 1;
		}
	});
}

describe('ValueTextEditor', () => {
	it('shows the resources of a row as one text, the names in the colour of links and the commas muted, on one line', () => {
		const { row } = renderValues();
		const editor = editorOf(row);

		expect(editor.getAttribute('contenteditable')).toBe('plaintext-only');
		expect(editor.textContent).toBe('A, B');
		expect(editor.querySelectorAll('.value-text-line')).toHaveLength(1);
		expect(Array.from(editor.querySelectorAll('.manchester-entity')).map(name => name.getAttribute('data-iri'))).toEqual([`${EXAMPLE_NAMESPACE}A`, `${EXAMPLE_NAMESPACE}B`]);
		expect(editor.querySelector('.manchester-comma')?.textContent).toBe(',');
	});

	it('frames the line of the caret while it has the focus, and no line once it is left', async () => {
		const { row } = renderValues();
		const editor = editorOf(row);

		await typeValueText(editor, 'A, B, ex:C');

		expect(editor.querySelector('.value-text-line')?.classList.contains('is-current')).toBe(true);

		await applyValueText(editor);

		expect(editor.querySelector('.value-text-line.is-current')).toBeNull();
	});

	it('changes no colour while typing, and colours the text read once it is applied', async () => {
		const { row } = renderValues();
		const editor = editorOf(row);

		await typeValueText(editor, 'A, B, ex:C');

		expect(editor.querySelector(`[data-iri="${EXAMPLE_NAMESPACE}C"]`)).toBeNull();

		await applyValueText(editor);

		expect(editor.querySelector(`[data-iri="${EXAMPLE_NAMESPACE}C"]`)?.textContent).toBe('ex:C');
	});

	it('applies the text by Enter and goes on to the values of the next row', async () => {
		const cardBody = withAnchors(createTestCardBody([
			createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B')]),
			createProperty('rdfs:label', [createLiteralView('Tree', 'en')])
		]));
		const { host, row } = renderValues({ cardBody });
		const editor = editorOf(row);

		await enterValueText(editor, 'A, ex:C');

		await waitFor(() => expect(document.activeElement?.closest('.statement-line')?.getAttribute('aria-label')).toBe('rdfs:label'));
		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, values: [{ kind: 'existing', anchor: cardBody.predicates[0].values[0].anchor }, { kind: 'term', term: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}C`) }] }]);
	});

	it('keeps the text typed by Escape and writes it as the editor is left, the row keeping the focus outside of a card', async () => {
		const { host, row } = renderValues();
		const editor = editorOf(row);

		await typeValueText(editor, 'A');
		await act(async () => {
			fireEvent.keyDown(editor, { key: 'Escape' });
		});

		expect(document.activeElement).toBe(row);
		await waitFor(() => expect(host.submitted[0]?.operations[0]).toMatchObject({ op: 'setValues', predicate: RDFS.seeAlso }));
		expect(editor.textContent).toBe('A');
	});

	it('applies the text by Ctrl+Enter, the command that adds a property elsewhere, and goes on to the values of the next row', async () => {
		const cardBody = withAnchors(createTestCardBody([
			createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B')]),
			createProperty('rdfs:label', [createLiteralView('Tree', 'en')])
		]));
		const { host, row } = renderValues({ cardBody });
		const editor = editorOf(row);

		await typeValueText(editor, 'A, ex:C');

		expect(await runCommand('insertBelow', editor)).toBe(true);
		await waitFor(() => expect(document.activeElement?.closest('.statement-line')?.getAttribute('aria-label')).toBe('rdfs:label'));
		expect(host.submitted[0].operations[0]).toMatchObject({ op: 'setValues', predicate: RDFS.seeAlso });
	});

	it('opens a new line by a comma typed at the end of a line of a text in rows', async () => {
		const { row } = renderValues();
		const editor = editorOf(row);

		await typeValueText(editor, 'A,\nB');

		expect(editor.querySelectorAll('.value-text-line')).toHaveLength(2);

		await putCaret(editor, 4);
		await act(async () => {
			fireEvent.keyDown(editor, { key: ',' });
		});

		expect(getValueTextOf(editor)).toBe('A,\nB,\n');
	});

	it('goes to the definition of a name clicked with Ctrl, or with Alt where Ctrl adds a cursor, without placing the caret', async () => {
		for (const [definitionModifier, modifier] of [['ctrlCmd', { ctrlKey: true, metaKey: true }], ['alt', { altKey: true }]] as const) {
			const { row, onGoToDefinition } = renderValues({ definitionModifier });
			const name = editorOf(row).querySelector<HTMLElement>(`[data-iri="${EXAMPLE_NAMESPACE}B"]`)!;
			const click = fireEvent.mouseDown(name, { button: 0, ...modifier });

			expect(click).toBe(false);
			expect(onGoToDefinition).toHaveBeenCalledWith(`${EXAMPLE_NAMESPACE}B`);
			expect(document.activeElement).not.toBe(editorOf(row));

			document.body.replaceChildren();
		}
	});

	it('goes to the definition of the name at the caret by F12', async () => {
		const { row, onGoToDefinition } = renderValues();
		const editor = editorOf(row);

		await typeValueText(editor, 'A, B');
		await putCaret(editor, 4);
		await act(async () => {
			fireEvent.keyDown(editor, { key: 'F12' });
		});

		expect(onGoToDefinition).toHaveBeenCalledWith(`${EXAMPLE_NAMESPACE}B`);
	});

	it('shows the values of a row that only reads as the same text, which follows a name clicked', async () => {
		const { row, onOpenExternal } = renderValues({ readOnly: true });
		const text = row.querySelector<HTMLElement>('.value-text')!;

		expect(within(row).queryByLabelText('Values')).toBeNull();
		expect(text.textContent).toBe('A, B');

		fireEvent.click(within(text).getByText('B'));

		// The document does not describe the resource, which is followed out of the editor.
		expect(onOpenExternal).toHaveBeenCalledWith(`${EXAMPLE_NAMESPACE}B`);
	});
});
