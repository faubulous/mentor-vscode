// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createEvent, fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { termToString } from 'rdf-string';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { EditingController } from '../state/editing-controller';
import { FormBlock } from '../state/form-block';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { applyValueText, chooseContextMenuItem, chooseMenuItem, enterValueText, renderWebview, runCommand, typeValueText } from '@src/utilities/mocks/webview-test-utils';
import { ClassExpressionServiceStub } from '@src/utilities/mocks/class-expression-service-stub';
import { EXAMPLE_NAMESPACE, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCardStates } from '../state/resource-card-states';
import { buildFormBlocks } from '../hooks/use-form-blocks';
import { BlockList } from './block-list';
import { getCommentEditingLabel } from './comment-field';

vi.mock('@src/views/webviews/views/form-editor/components/markdown-editor', () => import('@src/utilities/mocks/markdown-editor-stub'));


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

/**
 * Walk a stop on, as Ctrl+↑ or Ctrl+↓ do, and see where the focus lands.
 * @param command The move.
 * @param stop The element that takes the focus.
 */
async function walk(command: 'focusNextRow' | 'focusPreviousRow', stop: () => Element): Promise<void> {
	await runCommand(command);
	await vi.waitFor(() => expect(document.activeElement).toBe(stop()));
}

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
			const editing = new EditingController(host);
			const dataService = createResourceDataServiceStub();
			const scrollElement = createScrollElement(2000);
			const classExpressions = new ClassExpressionServiceStub();
			const ui = (resources: typeof RESOURCES) => (
				<FormEditorContext.Provider value={{ readOnly: false, editing, namespaces: [{ prefix: 'ex', iri: EXAMPLE_NAMESPACE }], resources, languageTags: {}, classExpressions }}>
					<BlockList blocks={buildFormBlocks(resources, [['The end']], filtering)} dataService={dataService} scrollElement={scrollElement} cardStates={ResourceCardStates.NONE} filtering={filtering} onToggle={() => undefined} />
				</FormEditorContext.Provider>
			);
			const resources = RESOURCES.slice(0, 2);
			const blocks: FormBlock[] = buildFormBlocks(resources, [['The end']], filtering);
			let rendered: ReturnType<typeof renderWebview> | undefined;

			await act(async () => {
				rendered = renderWebview(ui(resources));
			});

			/**
			 * Draw the list anew for the resources of a later version of the document.
			 * @param later The resources.
			 */
			const rerender = async (later: typeof RESOURCES): Promise<void> => {
				await act(async () => rendered?.rerender(ui(later)));
			};

			return { host, blocks, rerender };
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
		 * Choose an item of the menu of the card of a block, which a right-click on its title bar opens.
		 * @param id The identifier of the block.
		 * @param item The name of the item.
		 */
		async function chooseCardItem(id: string, item: string): Promise<void> {
			await chooseContextMenuItem(document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"] .resource-card-title-bar`)!, item);
		}

		/**
		 * Insert a block beside the card of a block from its menu, which opens the insert menu of the
		 * insertion point on that side of the card.
		 * @param id The identifier of the block.
		 * @param placement The side of the card.
		 * @param item The name of the item of the insert menu.
		 */
		async function insertBesideCard(id: string, placement: 'Above' | 'Below', item: string): Promise<void> {
			await chooseCardItem(id, `Insert ${placement}…`);
			await act(async () => {
				fireEvent.click(within(document.querySelector<HTMLElement>('.insertion-point .form-menu')!).getByRole('menuitem', { name: item, hidden: true }));
			});
		}

		/**
		 * The items of the menu of the card of a block; the menu is opened to read them and closed
		 * again.
		 * @param id The identifier of the block.
		 * @returns The names of the items.
		 */
		async function cardItems(id: string): Promise<string[]> {
			await act(async () => fireEvent.contextMenu(document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"] .resource-card-title-bar`)!));

			const menu = document.querySelector<HTMLElement>('.form-menu')!;
			const names = within(menu).getAllByRole('menuitem', { hidden: true }).map(item => item.querySelector('.form-menu-label')!.textContent!);

			await act(async () => fireEvent.keyDown(menu, { key: 'Escape' }));

			return names;
		}

		/**
		 * Choose an item of the insert menu of an insertion point, opened by a right-click on it.
		 * @param place Where the point stands, as its name tells: `after comment` for the end.
		 * @param item The name of the item.
		 */
		async function insertAt(place: string, item: string): Promise<void> {
			await chooseContextMenuItem(screen.getByRole('button', { name: `Insert ${place}. Enter for the menu` }), item);
		}

		it('adds a comment directly above a resource from the menu of its card', async () => {
			const { host, blocks } = await renderEditable();

			await insertBesideCard(blocks[2].id, 'Above', 'Insert Comment');
			await writeNewComment('About Thing1');

			expect(host.submitted[0].operations).toEqual([{ op: 'addComment', before: { subject: RESOURCES[1].subject }, lines: ['About Thing1'] }]);
			expect(screen.queryByLabelText(getCommentEditingLabel('New comment'))).toBeNull();
		});

		it('adds a comment under the comments above a resource, and at the end of the document', async () => {
			const { host, blocks } = await renderEditable();

			await insertBesideCard(blocks[1].id, 'Above', 'Insert Comment');
			await writeNewComment('Right above the resource');
			// The data of the list stays at its version: the first comment is settled without a change of it.
			await act(async () => host.settle({ ok: true, version: 1 }));
			await insertAt('after comment', 'Insert Comment');
			await writeNewComment('The very end');

			expect(host.submitted.map(edit => edit.operations[0])).toEqual([
				{ op: 'addComment', before: { subject: RESOURCES[0].subject }, lines: ['Right above the resource'] },
				{ op: 'addComment', before: undefined, lines: ['The very end'] }
			]);
		});

		it('writes nothing for a comment left empty', async () => {
			const { host, blocks } = await renderEditable();

			await insertBesideCard(blocks[2].id, 'Above', 'Insert Comment');
			await act(async () => fireEvent.blur(screen.getByLabelText(getCommentEditingLabel('New comment'))));

			expect(host.submitted).toEqual([]);
		});

		it('puts an insertion point before, between and after the blocks, and none while a filter narrows the list, leaving out what adds and moves cards', async () => {
			const { blocks } = await renderEditable();
			const names = Array.from(document.querySelectorAll('.insertion-point')).map(point => point.getAttribute('aria-label'));

			expect(names).toEqual([
				'Insert before comment. Enter for the menu',
				'Insert between comment and Thing0. Enter for the menu',
				'Insert between Thing0 and Thing1. Enter for the menu',
				'Insert between Thing1 and comment. Enter for the menu',
				'Insert after comment. Enter for the menu'
			]);
			expect(await cardItems(blocks[1].id)).toEqual(['Expand', 'Insert Above…', 'Insert Below…', 'Move Down', 'Copy IRI']);

			document.body.innerHTML = '';

			const filtered = await renderEditable(true);

			expect(screen.queryAllByRole('button', { name: /^Insert / })).toEqual([]);
			expect(await cardItems(filtered.blocks[0].id)).toEqual(['Expand', 'Copy IRI']);
		});

		it('adds a resource right above the card it is inserted above, under the comments over the card, and above the next resource when inserted below', async () => {
			const { blocks } = await renderEditable();

			await insertBesideCard(blocks[1].id, 'Above', 'Insert Resource');

			expect(screen.getByRole('article', { name: 'New resource' }).closest('[data-block-id]')?.getAttribute('data-index')).toBe('1');

			await act(async () => fireEvent.keyDown(within(screen.getByRole('article', { name: 'New resource' })).getByLabelText('Values'), { key: 'Escape' }));
			await insertBesideCard(blocks[1].id, 'Below', 'Insert Resource');

			expect(screen.getByRole('article', { name: 'New resource' }).closest('[data-block-id]')?.getAttribute('data-index')).toBe('2');
		});

		it('writes a resource added above a card once its type is chosen, under a new IRI in the namespace of its resources, and keeps its card as the document shows it', async () => {
			const { host, blocks, rerender } = await renderEditable();

			await insertBesideCard(blocks[2].id, 'Above', 'Insert Resource');

			const card = screen.getByRole('article', { name: 'New resource' });
			const editor = within(card).getByLabelText('Values');

			expect(card.querySelector('.resource-card-iri-text')?.textContent).toBe(`${EXAMPLE_NAMESPACE}NewResource`);
			expect(host.submitted).toEqual([]);

			await enterValueText(editor, 'ex:Plant');

			expect(host.submitted[0].operations).toEqual([{ op: 'addResource', subject: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}NewResource`), types: [RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`)], before: RESOURCES[1].subject, run: 0 }]);

			await act(async () => host.settle({ ok: true, version: 2 }));

			// The card stays until the document shows the resource, then it is the card of the resource, never drawn anew.
			expect(screen.getByRole('article', { name: 'New resource' })).toBe(card);

			await rerender([RESOURCES[0], createResourceListItem('NewResource'), RESOURCES[1]]);

			expect(screen.queryByRole('article', { name: 'New resource' })).toBeNull();
			expect(document.querySelector(`[data-resource-id="${CSS.escape(`${EXAMPLE_NAMESPACE}NewResource`)}"]`)).toBe(card);
			expect(card.className).toBe('resource-card is-expanded');
		});

		it.each(['blur', 'insertPropertyAfterField'] as const)('writes the type of a new resource where the focus leaves its card, keeping the card (%s)', async leave => {
			const { host, blocks } = await renderEditable();

			await insertBesideCard(blocks[2].id, 'Above', 'Insert Resource');

			const card = screen.getByRole('article', { name: 'New resource' });
			const editor = within(card).getByLabelText('Values');

			await typeValueText(editor, 'ex:Plant');

			// Alt+Enter adds a property to the card, and the focus leaves the type row for it.
			if (leave === 'insertPropertyAfterField') {
				await runCommand(leave, editor);
			}

			await applyValueText(editor);

			expect(host.submitted[0]?.operations).toEqual([{ op: 'addResource', subject: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}NewResource`), types: [RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`)], before: RESOURCES[1].subject, run: 0 }]);
			expect(screen.getByRole('article', { name: 'New resource' })).toBe(card);
		});

		it('opens the insert menu of the insertion point below a card by Insert Below in its title bar, and of the one above by Insert Above', async () => {
			const { blocks } = await renderEditable();
			const chevron = document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blocks[1].id)}"] .resource-card-chevron`)!;
			const gapBefore = (index: number) => document.querySelector<HTMLElement>(`.form-block[data-index="${index}"] > .insertion-point`)!;

			expect(await runCommand('insertBelow', chevron)).toBe(true);
			expect(gapBefore(2).getAttribute('aria-expanded')).toBe('true');

			await act(async () => fireEvent.keyDown(within(gapBefore(2)).getByRole('menu', { hidden: true }), { key: 'Escape' }));

			expect(await runCommand('insertAbove', chevron)).toBe(true);
			expect(gapBefore(1).getAttribute('aria-expanded')).toBe('true');
		});

		it('opens the insert menu of an insertion point by Shift+F10 while it has the focus, and by a right-click on it, but not by a click', async () => {
			await renderEditable();

			const gap = screen.getByRole('button', { name: 'Insert between Thing0 and Thing1. Enter for the menu' });

			await act(async () => fireEvent.click(gap));

			expect(gap.getAttribute('aria-expanded')).toBe('false');

			act(() => gap.focus());

			expect(await runCommand('openMenu', gap)).toBe(true);
			expect(gap.getAttribute('aria-expanded')).toBe('true');
			expect(within(gap).getByRole('menu', { hidden: true })).toBeTruthy();

			await act(async () => fireEvent.keyDown(within(gap).getByRole('menu', { hidden: true }), { key: 'Escape' }));

			expect(gap.getAttribute('aria-expanded')).toBe('false');

			await act(async () => fireEvent.contextMenu(gap, { clientX: 40 }));

			expect(gap.getAttribute('aria-expanded')).toBe('true');
		});

		it('adds a resource from an insertion point below the comments over the resource after it, its type field empty', async () => {
			const { host } = await renderEditable();

			await insertAt('between comment and Thing0', 'Insert Resource');

			const editor = within(screen.getByRole('article', { name: 'New resource' })).getByLabelText('Values');

			expect(editor.textContent).toBe('');

			await enterValueText(editor, 'ex:Plant');

			expect(host.submitted[0].operations).toEqual([{ op: 'addResource', subject: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}NewResource`), types: [RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`)], before: RESOURCES[0].subject, run: 1 }]);
		});

		it('adds a resource or a comment from the insertion point before the comments over a resource above them', async () => {
			const { host } = await renderEditable();

			await insertAt('before comment', 'Insert Comment');
			await writeNewComment('Before all');
			await act(async () => host.settle({ ok: true, version: 1 }));
			await insertAt('before comment', 'Insert Resource');

			await enterValueText(within(screen.getByRole('article', { name: 'New resource' })).getByLabelText('Values'), 'ex:Plant');

			expect(host.submitted.map(edit => edit.operations[0])).toEqual([
				{ op: 'addComment', before: { subject: RESOURCES[0].subject, run: 0 }, lines: ['Before all'] },
				{ op: 'addResource', subject: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}NewResource`), types: [RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}Plant`)], before: RESOURCES[0].subject, run: 0 }
			]);
		});

		it('gives up a resource added without a type when it is left', async () => {
			const { host, blocks } = await renderEditable();

			await insertBesideCard(blocks[2].id, 'Below', 'Insert Resource');
			await applyValueText(within(screen.getByRole('article', { name: 'New resource' })).getByLabelText('Values'));

			expect(screen.queryByRole('article', { name: 'New resource' })).toBeNull();
			expect(host.submitted).toEqual([]);
		});

		it('moves the focus block by block by the commands of ↑ and ↓ on the chevron of a card and on a comment at rest', async () => {
			const { blocks } = await renderEditable();
			const stopOf = (index: number) => document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blocks[index].id)}"] :is(.resource-card-chevron, .comment-body[tabindex="0"])`)!;
			const last = blocks.length - 1;

			expect(blocks.map(block => block.kind)).toEqual(['comment', 'resource', 'resource', 'comment']);

			await act(async () => stopOf(2).focus());
			await runCommand('focusNextCard');

			expect(document.activeElement).toBe(stopOf(last));

			await runCommand('focusPreviousCard');

			expect(document.activeElement).toBe(stopOf(2));

			await runCommand('focusPreviousCard');
			await runCommand('focusPreviousCard');

			expect(document.activeElement).toBe(stopOf(0));
		});

		it('walks Ctrl+↑ and Ctrl+↓ from the fields of a card to its chevron and on over the insertion point to the cards around it, where Ctrl+← collapses a card and Ctrl+→ expands it, then goes on to its first row', async () => {
			const resources = RESOURCES.slice(0, 2);
			const blocks = buildFormBlocks(resources, [], false);
			const cardBodies = resources.map(resource => withAnchors({ ...createTestCardBody([createProperty('rdfs:label', [createLiteralView(resource.label)])]), subject: resource.subject }));
			const [first, second] = resources.map(resource => termToString(resource.subject));
			const cardOf = (id: string) => document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"] .resource-card`)!;
			const chevronOf = (id: string) => cardOf(id).querySelector<HTMLElement>('.resource-card-chevron')!;
			const addPropertyOf = (id: string) => cardOf(id).querySelector<HTMLElement>('.resource-card-body > .statement-list > .add-property-row .input-field');
			const gap = () => screen.getByRole('button', { name: 'Insert between Thing0 and Thing1. Enter for the menu' });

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

			// Down from the last field of the first card over the insertion point to the chevron of the next, and back up.
			await act(async () => addPropertyOf(first)!.focus());
			await walk('focusNextRow', gap);
			await walk('focusNextRow', () => chevronOf(second));
			await walk('focusPreviousRow', gap);
			await walk('focusPreviousRow', () => addPropertyOf(first)!);

			// Collapsed at its chevron, the card is passed over to the chevron of the next and back.
			await act(async () => chevronOf(first).focus());
			await runCommand('focusPreviousCell');

			expect(cardOf(first).classList.contains('is-expanded')).toBe(false);
			expect(document.activeElement).toBe(chevronOf(first));

			await walk('focusNextRow', gap);
			await walk('focusNextRow', () => chevronOf(second));
			await walk('focusPreviousRow', gap);
			await walk('focusPreviousRow', () => chevronOf(first));

			// Expanded again, the chevron keeps the focus; the next Ctrl+→ goes on to the predicate of the first row of the card, its type, then up to the chevron and down again.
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

		it('walks Ctrl+↑ and Ctrl+↓ over a comment between the cards and the insertion points around it to the end of the document, a comment being edited keeping the keys', async () => {
			const resources = RESOURCES.slice(0, 2);
			const blocks = buildFormBlocks(resources, [], false);
			const chevronOf = (index: number) => document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(termToString(resources[index].subject))}"] .resource-card-chevron`)!;
			const gap = (place: string) => () => screen.getByRole('button', { name: `Insert ${place}. Enter for the menu` });
			const comment = () => screen.getByRole('group', { name: 'Comment' });

			await act(async () => {
				renderWebview(
					<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(createEditingHostStub()), namespaces: [], resources, languageTags: {} }}>
						<BlockList blocks={blocks} dataService={createResourceDataServiceStub([])} scrollElement={createScrollElement(2000)} cardStates={ResourceCardStates.fromOpenCards([])} onToggle={() => undefined} />
					</FormEditorContext.Provider>
				);
			});

			await act(async () => chevronOf(0).focus());
			await walk('focusPreviousRow', gap('between comment and Thing0'));
			await walk('focusPreviousRow', comment);
			await walk('focusPreviousRow', gap('before comment'));
			await walk('focusPreviousRow', gap('before comment'));
			await walk('focusNextRow', comment);

			// Enter opens the comment, whose text keeps Ctrl+↓ while it is edited.
			await act(async () => fireEvent.keyDown(comment(), { key: 'Enter' }));

			const text = screen.getByLabelText(getCommentEditingLabel('Comment'));

			await walk('focusNextRow', () => text);
			await act(async () => fireEvent.keyDown(text, { key: 'Escape' }));
			await walk('focusNextRow', gap('between comment and Thing0'));
			await walk('focusNextRow', () => chevronOf(0));
			await walk('focusNextRow', gap('between Thing0 and Thing1'));
			await walk('focusNextRow', () => chevronOf(1));
			await walk('focusNextRow', gap('after Thing1'));
			await walk('focusNextRow', gap('after Thing1'));
		});

		it('moves a resource down from the menu of its card, and a comment of its own up from its menu', async () => {
			const { host, blocks } = await renderEditable();

			await chooseCardItem(blocks[1].id, 'Move Down');
			await act(async () => host.settle({ ok: true, version: 1 }));
			await chooseMenuItem(document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blocks[3].id)}"] .comment-menu > .icon-button`)!, 'Move up');

			expect(host.submitted.map(edit => edit.operations)).toEqual([
				[{ op: 'moveResource', subject: RESOURCES[0].subject, direction: 'down' }],
				[{ op: 'moveComment', at: { kind: 'document', run: 0 }, direction: 'up' }]
			]);
		});

		describe('dragging a card by its title bar', () => {
			/**
			 * A data transfer as jsdom lacks one: it takes what a drag sets and ignores it.
			 */
			const dataTransfer = { effectAllowed: '', dropEffect: '', setData: () => undefined };

			/**
			 * The block element of a block, by its identifier.
			 */
			function blockOf(id: string): HTMLElement {
				return document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`)!;
			}

			/**
			 * Lay the insertion points out one under the other, a hundred pixels apart, as jsdom lays
			 * nothing out: the one before the block of an index at that index times a hundred, the one at
			 * the end of the list after them.
			 * @returns The list of the blocks.
			 */
			function layOutInsertionPoints(): HTMLElement {
				const points = Array.from(document.querySelectorAll<HTMLElement>('.insertion-point'));

				points.forEach((point, index) => {
					point.getBoundingClientRect = () => ({ top: index * 100, height: 10 }) as DOMRect;
				});

				return document.querySelector<HTMLElement>('.form-block')!.parentElement!;
			}

			/**
			 * Fire a drag event at a height, which jsdom does not take from the init of the event.
			 * @param create Makes the event.
			 * @param target The element the event is fired at.
			 * @param clientY The height.
			 */
			async function fireAt(create: typeof createEvent.dragOver, target: HTMLElement, clientY: number): Promise<void> {
				await act(async () => {
					fireEvent(target, Object.defineProperty(create(target, { dataTransfer }), 'clientY', { value: clientY }));
				});
			}

			it('dims the dragged card, marks the insertion point nearest the pointer, and moves the card there on the drop', async () => {
				const { host, blocks } = await renderEditable();
				const titleBar = blockOf(blocks[2].id).querySelector<HTMLElement>('.resource-card-title-bar')!;

				expect(titleBar.getAttribute('draggable')).toBe('true');

				const list = layOutInsertionPoints();

				await act(async () => {
					fireEvent.dragStart(titleBar, { dataTransfer });
				});

				expect(blockOf(blocks[2].id).classList.contains('is-dragged')).toBe(true);

				await fireAt(createEvent.dragOver, list, 4);

				expect(blockOf(blocks[0].id).querySelector(':scope > .insertion-point')!.classList.contains('is-drop-target')).toBe(true);

				await fireAt(createEvent.drop, list, 1000);

				// Above the comment of the first resource, which belongs to it.
				expect(host.submitted.map(edit => edit.operations)).toEqual([[{ op: 'moveResourceTo', subject: RESOURCES[1].subject, before: RESOURCES[0].subject, run: 0 }]]);
				expect(document.querySelector('.is-drop-target, .is-dragged')).toBeNull();
			});

			it('marks no insertion point and moves nothing where the card would stay in its place', async () => {
				const { host, blocks } = await renderEditable();
				const titleBar = blockOf(blocks[1].id).querySelector<HTMLElement>('.resource-card-title-bar')!;
				const list = layOutInsertionPoints();

				await act(async () => {
					fireEvent.dragStart(titleBar, { dataTransfer });
				});

				// The insertion points above the comment of the card, between them, and after the card.
				for (const clientY of [4, 104, 204]) {
					await fireAt(createEvent.dragOver, list, clientY);

					expect(document.querySelector('.is-drop-target')).toBeNull();
				}

				await fireAt(createEvent.drop, list, 204);

				expect(host.submitted).toEqual([]);
			});
		});
	});
});
