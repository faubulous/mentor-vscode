import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, render, within } from '@testing-library/react';
import { RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { TEST_NAMESPACES, TEST_SUBJECT, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { IFormClipboardService } from '../services/form-clipboard-service.interface';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { StatementList } from './statement-list';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * A card of a label and a comment, their values written at the anchors 110 and 120.
 */
const CARD_BODY = withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')]), createProperty('rdfs:comment', [createLiteralView('x')])]));

/**
 * Render the card, edited, with a clipboard that holds a text and reads it as a comment, and record
 * what is revealed in the text editor.
 * @returns The host the edits go to and what was revealed.
 */
function renderCard() {
	const host = createEditingHostStub();
	const onRevealOffset = vi.fn();
	const dataService = createResourceDataServiceStub([CARD_BODY]);
	const clipboard: IFormClipboardService = {
		copy: () => undefined,
		readPasted: () => Promise.resolve(undefined),
		copyResource: () => undefined,
		copyStatement: () => undefined,
		readPastedProperties: () => Promise.resolve([{ predicate: RDFS.comment, values: [{ kind: 'term', term: RdfDataFactory.literal('pasted') }] }]),
		readText: () => Promise.resolve('pasted')
	};

	render(
		<div className="form-editor">
			<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(host), clipboard, namespaces: NAMESPACES, languageTags: {}, onRevealOffset }}>
				<article className="resource-card is-expanded" style={{ width: 800 }}>
					<div className="resource-card-body">
						<StatementList cardBody={CARD_BODY} dataService={dataService} depth={0} visited={[CARD_BODY.subject]} />
					</div>
				</article>
			</FormEditorContext.Provider>
		</div>
	);

	return { host, onRevealOffset, version: dataService.version };
}

/**
 * The items of the open menu, each by its name and its key after it.
 * @returns The items.
 */
function menuItems(): string[] {
	const menu = document.querySelector<HTMLElement>('.form-menu');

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
 * The text area of the literal of a row.
 * @param predicate The predicate of the row.
 * @returns The text area.
 */
function literalOf(predicate: string): HTMLTextAreaElement {
	return within(document.querySelector<HTMLElement>(`.statement-line[aria-label="${predicate}"]`)!).getByLabelText('Value 1') as HTMLTextAreaElement;
}

describe('The menus of a literal and of the Add property row, in a browser', () => {
	it('opens the menu of a literal by its key in its text, and pastes the text on the clipboard where the caret stands', async () => {
		renderCard();

		const field = literalOf('rdfs:label');

		await userEvent.click(field);
		act(() => field.setSelectionRange(2, 2));
		await runCommand('openMenu', field);

		await expect.poll(menuItems).toEqual(['Cut Ctrl+X', 'Copy Ctrl+C', 'Paste Ctrl+V', 'Reveal in Editor', 'Remove']);

		await choose('Paste');

		await expect.poll(() => field.value).toBe('Trpastedee');
		expect(document.activeElement).toBe(field);
	});

	it('reveals a literal and removes it from its menu, which a right-click in its text opens', async () => {
		const { host, onRevealOffset, version } = renderCard();
		const field = literalOf('rdfs:label');

		await userEvent.click(field, { button: 'right' });
		await expect.poll(menuItems).toContain('Reveal in Editor');
		await choose('Reveal in Editor');

		expect(onRevealOffset).toHaveBeenCalledWith(version, 110);

		await userEvent.click(literalOf('rdfs:label'), { button: 'right' });
		await expect.poll(menuItems).toContain('Remove');
		await choose('Remove');

		await expect.poll(() => host.submitted.length).toBe(1);
		expect(host.submitted[0].operations).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [] }]);
	});

	it('adds the statements on the clipboard to the card from the menu of the Add property row, after the values a predicate has', async () => {
		const { host } = renderCard();

		await userEvent.click(document.querySelector<HTMLElement>('.add-property-row')!, { button: 'right' });
		await expect.poll(menuItems).toEqual(['Paste', 'Reveal in Editor']);
		await choose('Paste');

		await expect.poll(() => host.submitted.length).toBe(1);
		expect(host.submitted[0].operations).toEqual([{
			op: 'setValues',
			subject: TEST_SUBJECT,
			predicate: RDFS.comment,
			values: [{ kind: 'existing', anchor: 120 }, { kind: 'term', term: RdfDataFactory.literal('pasted') }]
		}]);
	});
});
