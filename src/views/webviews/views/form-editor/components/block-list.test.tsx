// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { termToString } from 'rdf-string';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { EditingController } from '../state/editing-controller';
import { FormBlock } from '../state/form-block';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { chooseMenuItem, renderWebview, runCommand, typeInto } from '@src/utilities/mocks/webview-test-utils';
import { EXAMPLE_NAMESPACE, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCardStates } from '../state/resource-card-states';
import { buildFormBlocks } from '../hooks/use-form-blocks';
import { BlockList } from './block-list';
import { getCommentEditingLabel } from './comment-field';

/**
 * A resize observer for jsdom, which reports the size an element claims through its bounding rectangle.
 */
class FakeResizeObserver {
	constructor(private readonly _callback: ResizeObserverCallback) { }

	observe(target: Element): void {
		this._callback([{ target, contentRect: target.getBoundingClientRect() } as ResizeObserverEntry], this as unknown as ResizeObserver);
	}

	unobserve(): void { }

	disconnect(): void { }
}

/**
 * Make a scroll container of a given height.
 */
function createScrollElement(height: number): HTMLDivElement {
	const element = document.createElement('div');

	element.getBoundingClientRect = () => ({ top: 0, left: 0, width: 800, height, bottom: height, right: 800, x: 0, y: 0, toJSON: () => undefined });
	Object.defineProperty(element, 'clientHeight', { value: height });
	Object.defineProperty(element, 'scrollHeight', { value: 10000 });
	document.body.appendChild(element);

	return element;
}

const RESOURCES = Array.from({ length: 200 }, (_, index) => createResourceListItem(`Thing${index}`, { comments: index === 0 ? [['About the file']] : undefined }));

describe('BlockList', () => {
	const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');

	beforeEach(() => {
		vi.stubGlobal('ResizeObserver', FakeResizeObserver);
		// jsdom lays nothing out: every row claims the height of a collapsed entry.
		Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
			configurable: true,
			get(this: HTMLElement) {
				return this.classList.contains('form-block') ? 66 : 0;
			}
		});
	});

	afterEach(() => {
		if (offsetHeight) {
			Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeight);
		}

		vi.unstubAllGlobals();
	});

	it('renders the rows of the window only and asks for the statements around it', async () => {
		const dataService = createResourceDataServiceStub();
		const scrollElement = createScrollElement(600);
		const blocks = buildFormBlocks(RESOURCES, [['The end']], false);

		await act(async () => {
			renderWebview(
				<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}>
					<BlockList blocks={blocks} dataService={dataService} scrollElement={scrollElement} cardStates={ResourceCardStates.NONE} onToggle={() => undefined} />
				</FormEditorContext.Provider>
			);
		});

		const rendered = document.querySelectorAll('.form-block').length;

		expect(rendered).toBeGreaterThan(0);
		expect(rendered).toBeLessThan(blocks.length);
		expect(screen.getByText('About the file').closest('.comment-block-text')).not.toBeNull();
		expect(document.querySelector('.form-block')?.getAttribute('data-block-id')).toBe(blocks[0].id);
		expect(dataService.requested.length).toBeGreaterThan(0);
		expect(dataService.requested.length).toBeLessThan(RESOURCES.length);
		expect(dataService.requested[0]).toBe(RESOURCES[0].subject);
	});

	describe('adding and moving blocks', () => {
		/**
		 * Render the first blocks of a short document in a form that can write it.
		 * @param filtering Whether a filter narrows the list.
		 * @returns The recording host and the blocks.
		 */
		async function renderEditable(filtering = false) {
			const host = createEditingHostStub();
			const blocks: FormBlock[] = buildFormBlocks(RESOURCES.slice(0, 2), [['The end']], filtering);

			await act(async () => {
				renderWebview(
					<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(host), namespaces: [{ prefix: 'ex', iri: EXAMPLE_NAMESPACE }], resources: RESOURCES.slice(0, 2), languageTags: {} }}>
						<BlockList blocks={blocks} dataService={createResourceDataServiceStub()} scrollElement={createScrollElement(2000)} cardStates={ResourceCardStates.NONE} filtering={filtering} onToggle={() => undefined} />
					</FormEditorContext.Provider>
				);
			});

			return { host, blocks };
		}

		/**
		 * Type a comment into the field that is asked for and leave it.
		 * @param text The text.
		 */
		async function writeNewComment(text: string): Promise<void> {
			const field = screen.getByLabelText(getCommentEditingLabel('New comment'));

			expect(document.activeElement).toBe(field);

			await act(async () => {
				fireEvent.change(field, { target: { value: text } });
				fireEvent.blur(field);
			});
		}

		/**
		 * Choose an item of the ⋮ menu of the card of a block.
		 * @param id The identifier of the block.
		 * @param item The name of the item.
		 */
		async function chooseCardItem(id: string, item: string): Promise<void> {
			await chooseMenuItem(document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"] .resource-card-menu > .icon-button`)!, item);
		}

		/**
		 * The items of the ⋮ menu of the card of a block that cannot be chosen; the menu is opened to
		 * read them and closed again.
		 * @param id The identifier of the block.
		 * @returns The names of the items.
		 */
		async function disabledCardItems(id: string): Promise<string[]> {
			await act(async () => fireEvent.click(document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"] .resource-card-menu > .icon-button`)!));

			const menu = document.querySelector<HTMLElement>('.form-menu')!;
			const names = within(menu).getAllByRole('menuitem', { hidden: true }).filter(item => (item as HTMLButtonElement).disabled).map(item => item.querySelector('.form-menu-label')!.textContent!);

			await act(async () => fireEvent.keyDown(menu, { key: 'Escape' }));

			return names;
		}

		/**
		 * Press a button that ends the list.
		 * @param name The name of the button.
		 */
		async function pressEnd(name: string): Promise<void> {
			await act(async () => fireEvent.click(screen.getByRole('button', { name })));
		}

		it('adds a comment directly above a resource from the menu of its card', async () => {
			const { host, blocks } = await renderEditable();

			await chooseCardItem(blocks[2].id, 'Add comment above');
			await writeNewComment('About Thing1');

			expect(host.submitted[0].operations).toEqual([{ op: 'addComment', before: { subject: RESOURCES[1].subject }, lines: ['About Thing1'] }]);
			expect(screen.queryByLabelText(getCommentEditingLabel('New comment'))).toBeNull();
		});

		it('adds a comment under the comments above a resource, and at the end of the document', async () => {
			const { host, blocks } = await renderEditable();

			await chooseCardItem(blocks[1].id, 'Add comment above');
			await writeNewComment('Right above the resource');
			// The data of the list stays at its version: the first comment is settled without a change of it.
			await act(async () => host.settle({ ok: true, version: 1 }));
			await pressEnd('Add comment');
			await writeNewComment('The very end');

			expect(host.submitted.map(edit => edit.operations[0])).toEqual([
				{ op: 'addComment', before: { subject: RESOURCES[0].subject }, lines: ['Right above the resource'] },
				{ op: 'addComment', before: undefined, lines: ['The very end'] }
			]);
		});

		it('writes nothing for a comment left empty', async () => {
			const { host, blocks } = await renderEditable();

			await chooseCardItem(blocks[2].id, 'Add comment above');
			await act(async () => fireEvent.blur(screen.getByLabelText(getCommentEditingLabel('New comment'))));

			expect(host.submitted).toEqual([]);
		});

		it('ends the list with Add resource and Add comment, and offers neither while a filter narrows the list, dimming what adds and moves cards', async () => {
			const { blocks } = await renderEditable();

			expect(screen.getByRole('button', { name: 'Add resource' })).toBeTruthy();
			expect(await disabledCardItems(blocks[1].id)).toEqual(['Move up', 'Remove resource']);

			document.body.innerHTML = '';

			const filtered = await renderEditable(true);

			expect(screen.queryByRole('button', { name: 'Add resource' })).toBeNull();
			expect(screen.queryByRole('button', { name: 'Add comment' })).toBeNull();
			expect(await disabledCardItems(filtered.blocks[0].id)).toEqual(['Insert resource above', 'Insert resource below', 'Add comment above', 'Move up', 'Move down', 'Remove resource']);
		});

		it('adds a resource above the comments over the card it is inserted above, and above the next resource when inserted below', async () => {
			const { blocks } = await renderEditable();

			await chooseCardItem(blocks[1].id, 'Insert resource above');

			expect(screen.getByRole('article', { name: 'New resource' }).closest('[data-block-id]')?.getAttribute('data-block-id')).toBe(blocks[0].id);

			await act(async () => fireEvent.keyDown(within(screen.getByRole('article', { name: 'New resource' })).getByLabelText('New value'), { key: 'Escape' }));
			await chooseCardItem(blocks[1].id, 'Insert resource below');

			expect(screen.getByRole('article', { name: 'New resource' }).closest('[data-block-id]')?.getAttribute('data-block-id')).toBe(blocks[2].id);
		});

		it('writes a resource added above a card once its type is chosen, under a new IRI in the namespace of its resources', async () => {
			const { host, blocks } = await renderEditable();

			await chooseCardItem(blocks[2].id, 'Insert resource above');

			const card = screen.getByRole('article', { name: 'New resource' });
			const input = within(card).getByLabelText('New value');

			expect(card.querySelector('.resource-card-iri-text')?.textContent).toBe('ex:NewResource');
			expect(host.submitted).toEqual([]);

			typeInto(input, 'ex:Plant');
			await act(async () => fireEvent.keyDown(input, { key: 'Enter' }));

			expect(host.submitted[0].operations).toEqual([{ op: 'addResource', subject: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}NewResource`), types: [RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`)], before: RESOURCES[1].subject }]);

			await act(async () => host.settle({ ok: true, version: 2 }));

			expect(screen.queryByRole('article', { name: 'New resource' })).toBeNull();
		});

		it('gives up a resource added without a type when it is left', async () => {
			const { host } = await renderEditable();

			await pressEnd('Add resource');
			await act(async () => fireEvent.blur(within(screen.getByRole('article', { name: 'New resource' })).getByLabelText('New value')));

			expect(screen.queryByRole('article', { name: 'New resource' })).toBeNull();
			expect(host.submitted).toEqual([]);
		});

		it('moves the focus to the next and the previous card by their commands, skipping the comments between them', async () => {
			const { blocks } = await renderEditable();
			const chevronOf = (id: string) => document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"] .resource-card-chevron`)!;

			await act(async () => chevronOf(blocks[1].id).focus());
			await runCommand('focusNextCard');

			expect(document.activeElement).toBe(chevronOf(blocks[2].id));

			await runCommand('focusPreviousCard');

			expect(document.activeElement).toBe(chevronOf(blocks[1].id));
		});

		it('walks Ctrl+↑ and Ctrl+↓ from the fields of a card to its chevron and on to the cards around it, where Ctrl+← collapses a card and Ctrl+→ expands it, then goes on to its type', async () => {
			const resources = RESOURCES.slice(0, 2);
			const blocks = buildFormBlocks(resources, [], false);
			const cardBodies = resources.map(resource => withAnchors({ ...createTestCardBody([createProperty('rdfs:label', [createLiteralView(resource.label)])]), subject: resource.subject }));
			const [first, second] = resources.map(resource => termToString(resource.subject));
			const cardOf = (id: string) => document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"] .resource-card`)!;
			const chevronOf = (id: string) => cardOf(id).querySelector<HTMLElement>('.resource-card-chevron')!;
			const addPropertyOf = (id: string) => cardOf(id).querySelector<HTMLElement>('.resource-card-body > .statement-list > .add-property-row .input-field');

			/**
			 * The list of the cards, the first card expanded, the cards collapsing and expanding by their chevrons.
			 */
			function Cards(): React.JSX.Element {
				const [cardStates, setCardStates] = useState(() => ResourceCardStates.fromOpenCards([first]));
				const toggle = (resource: NamedNode | BlankNode): void => setCardStates(current => current.toggle(termToString(resource)));

				return <BlockList blocks={blocks} dataService={createResourceDataServiceStub(cardBodies)} scrollElement={createScrollElement(2000)} cardStates={cardStates} onToggle={toggle} />;
			}

			await act(async () => {
				renderWebview(
					<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(createEditingHostStub()), namespaces: [{ prefix: 'ex', iri: EXAMPLE_NAMESPACE }], resources, languageTags: {} }}>
						<Cards />
					</FormEditorContext.Provider>
				);
			});

			await vi.waitFor(() => expect(addPropertyOf(first)).not.toBeNull());

			// Down from the last field of the first card to the chevron of the next, and back up.
			await act(async () => addPropertyOf(first)!.focus());
			await runCommand('focusNextRow');

			expect(document.activeElement).toBe(chevronOf(second));

			await runCommand('focusPreviousRow');

			expect(document.activeElement).toBe(addPropertyOf(first));

			// Collapsed at its chevron, the card is passed over to the chevron of the next and back.
			await act(async () => chevronOf(first).focus());
			await runCommand('focusPreviousCell');

			expect(cardOf(first).classList.contains('is-expanded')).toBe(false);
			expect(document.activeElement).toBe(chevronOf(first));

			await runCommand('focusNextRow');

			expect(document.activeElement).toBe(chevronOf(second));

			await runCommand('focusPreviousRow');

			expect(document.activeElement).toBe(chevronOf(first));

			// Expanded again, the chevron keeps the focus; the next Ctrl+→ goes on to the type of the card, then up to the chevron and down again.
			await runCommand('focusNextCell');

			expect(cardOf(first).classList.contains('is-expanded')).toBe(true);
			expect(document.activeElement).toBe(chevronOf(first));

			await runCommand('focusNextCell');

			await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('type'));

			const type = document.activeElement;

			await runCommand('focusPreviousRow');

			expect(document.activeElement).toBe(chevronOf(first));

			await runCommand('focusNextRow');

			expect(document.activeElement).toBe(type);

			// Ctrl+← goes back to the chevron, which keeps the card expanded.
			await runCommand('focusPreviousCell');

			expect(document.activeElement).toBe(chevronOf(first));
			expect(cardOf(first).classList.contains('is-expanded')).toBe(true);
		});

		it('moves a resource down from the menu of its card, and a comment of its own up from its menu', async () => {
			const { host, blocks } = await renderEditable();

			await chooseCardItem(blocks[1].id, 'Move down');
			await act(async () => host.settle({ ok: true, version: 1 }));
			await chooseMenuItem(document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blocks[3].id)}"] .comment-menu > .icon-button`)!, 'Move up');

			expect(host.submitted.map(edit => edit.operations)).toEqual([
				[{ op: 'moveResource', subject: RESOURCES[0].subject, direction: 'down' }],
				[{ op: 'moveComment', at: { kind: 'document', run: 0 }, direction: 'up' }]
			]);
		});
	});
});
