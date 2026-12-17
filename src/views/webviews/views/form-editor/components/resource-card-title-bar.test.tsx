// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { chooseContextMenuItem, renderWebview } from '@src/utilities/mocks/webview-test-utils';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { ResourceListItemData } from '../form-editor-model';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { useMenu } from '../hooks/use-menu';
import { ResourceCardTitleBar, ResourceCardTitleBarProps } from './resource-card-title-bar';

const TREE = createResourceListItem('Tree', { usageCount: 2, position: { line: 3, character: 0 }, typeIri: 'http://x/Tree', typeLabel: 'Tree', types: createTypePills('Tree', 'Plant') });

/**
 * Render the title bar of a card, with the callbacks of the form recorded.
 * @param listItem The resource.
 * @param context What the form provides besides.
 * @param expanded Whether the card is expanded.
 */
function renderTitleBar(listItem: ResourceListItemData = TREE, context: Partial<FormEditorContextValue> = {}, expanded = true) {
	const onRevealInTextEditor = vi.fn();
	const onRemoveResource = vi.fn();
	const onToggle = vi.fn();

	const { container } = renderWebview(
		<FormEditorContext.Provider value={{ readOnly: false, namespaces: [], languageTags: {}, onRevealInTextEditor, onRemoveResource, ...context }}>
			<TitleBar cardHeader={listItem} expanded={expanded} onToggle={onToggle} labelled />
		</FormEditorContext.Provider>
	);

	return { container, onRevealInTextEditor, onRemoveResource, onToggle };
}

/**
 * The title bar with a menu of its own, which a right-click opens, as the card gives it one.
 * @param props The title bar but its menu and the actions of the card.
 * @returns The title bar.
 */
function TitleBar(props: Omit<ResourceCardTitleBarProps, 'menu' | 'actions'>): React.JSX.Element {
	const menu = useMenu();

	return <article onContextMenu={menu.openOnContextMenu}><ResourceCardTitleBar {...props} actions={{}} menu={menu} /></article>;
}

/**
 * The title bar of an expanded card holding nested cards, which its menu expands and collapses.
 * @param props What expands and collapses the nested cards.
 * @param props.onExpandNested Expands the nested cards.
 * @param props.onCollapseNested Collapses the nested cards.
 * @returns The title bar.
 */
function NestedTitleBar({ onExpandNested, onCollapseNested }: { onExpandNested: () => void; onCollapseNested: () => void }): React.JSX.Element {
	const menu = useMenu();

	return <article onContextMenu={menu.openOnContextMenu}><ResourceCardTitleBar cardHeader={TREE} expanded onToggle={() => undefined} labelled actions={{ expandAll: onExpandNested, collapseAll: onCollapseNested }} menu={menu} /></article>;
}

/**
 * Choose an item of the menu of the card, which a right-click on the title bar opens.
 * @param container The element the title bar is rendered in.
 * @param item The name of the item.
 */
async function pick(container: HTMLElement, item: string): Promise<void> {
	await chooseContextMenuItem(container.querySelector<HTMLElement>('.resource-card-title-bar')!, item);
}

/**
 * The items of the menu of the card by group, each by its name, its key after it and `(disabled)` where it
 * cannot be chosen; the menu is opened to read them and closed again.
 * @param container The element the title bar is rendered in.
 * @returns The groups of items.
 */
async function itemsOf(container: HTMLElement): Promise<string[][]> {
	await act(async () => {
		fireEvent.contextMenu(container.querySelector<HTMLElement>('.resource-card-title-bar')!);
	});

	const menu = document.querySelector<HTMLElement>('.form-menu')!;
	const groups = Array.from(menu.querySelectorAll('.form-menu-group')).map(group => within(group as HTMLElement).getAllByRole('menuitem', { hidden: true }).map(item => {
		const key = item.querySelector('.form-menu-key')?.textContent;

		return `${item.querySelector('.form-menu-label')?.textContent}${key ? ` ${key}` : ''}${(item as HTMLButtonElement).disabled ? ' (disabled)' : ''}`;
	}));

	await act(async () => {
		fireEvent.keyDown(menu, { key: 'Escape' });
	});

	return groups;
}

describe('ResourceCardTitleBar', () => {
	it('toggles the card from the expander and shows the usage count', async () => {
		const { onToggle } = renderTitleBar();

		await userEvent.click(screen.getByRole('button', { name: 'Collapse' }));

		expect(onToggle).toHaveBeenCalledTimes(1);
		expect(screen.getByTitle('2 usages').textContent).toBe('2 usages');
	});

	it('leads a collapsed card with the icon of its types, and names the resource after it where it is labelled', () => {
		const { container } = renderTitleBar(TREE, {}, false);
		const bar = container.querySelector<HTMLElement>('.resource-card-title-bar')!;

		expect(Array.from(bar.children).map(child => child.className.split(' ')[0])).toEqual(['type-icon', 'resource-card-label', 'resource-card-title-end', 'icon-button']);
		expect(bar.querySelector('.card-expander vscode-icon')?.getAttribute('name')).toBe('chevron-down');
		expect(bar.querySelector('.resource-card-label')?.textContent).toBe(TREE.label);
		expect(within(bar).getByRole('img', { name: 'Tree, Plant' }).classList.contains('type-icon')).toBe(true);
		expect(bar.querySelector('.type-icon-label')).toBeNull();
		expect(screen.queryByRole('button', { name: /all nested/ })).toBeNull();
	});

	it('shows the icon of the kind of a resource without a type in its icon', () => {
		const { container } = renderTitleBar({ ...TREE, types: undefined }, {}, false);

		expect(container.querySelector('.type-icon > .resource-icon')?.getAttribute('data-icon')).toBe(TREE.iconName);
		expect(container.querySelector('.type-icon')?.getAttribute('aria-label')).toBe('Tree');
	});

	it('names the resource by its label after the icon while collapsed, and by its prefixed name once expanded, without its types', () => {
		const { container } = renderTitleBar(TREE, { readOnly: true });
		const bar = container.querySelector<HTMLElement>('.resource-card-title-bar')!;

		expect(bar.querySelector('.type-icon + .resource-card-iri')?.getAttribute('title')).toBe(TREE.subject.value);
		expect(bar.querySelector('.resource-card-iri-text')?.textContent).toBe(TREE.prefixedName);
		expect(bar.querySelector('.resource-card-label')).toBeNull();
		expect(bar.querySelector('.statement-line')).toBeNull();

		cleanup();

		const collapsed = renderTitleBar(TREE, {}, false).container;

		expect(collapsed.querySelector('.resource-card-iri')).toBeNull();
		expect(collapsed.querySelector('.type-icon + .resource-card-label')?.textContent).toBe(TREE.label);
	});

	it('names a blank node without a label by its statements, muted, collapsed and expanded', () => {
		const node = { ...TREE, subject: RdfDataFactory.blankNode('b1'), label: '', hasLabel: false, prefixedName: undefined, summary: [{ predicate: 'unionOf', values: ['process', 'process boundary'] }, { predicate: 'type', values: ['Class'] }] };
		const { container } = renderTitleBar(node, {}, false);
		const summary = container.querySelector<HTMLElement>('.resource-card-title-bar > .resource-card-summary')!;

		expect(Array.from(summary.children, statement => statement.textContent)).toEqual(['unionOf process, process boundary', 'type Class']);
		expect(summary.querySelector('.resource-card-summary-predicate')?.textContent).toBe('unionOf');
		expect(container.querySelector('.resource-card-label')).toBeNull();

		cleanup();

		const expanded = renderTitleBar(node, {}, true).container;

		expect(expanded.querySelector('.type-icon + .resource-card-summary')).not.toBeNull();
		expect(expanded.querySelector('.resource-card-label')).toBeNull();
	});

	it('expands a collapsed card on a click anywhere on its header, and puts the focus on its expander', async () => {
		const { container, onToggle } = renderTitleBar(TREE, {}, false);

		await userEvent.click(container.querySelector<HTMLElement>('.resource-card-label')!);

		expect(onToggle).toHaveBeenCalledTimes(1);
		expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Expand' }));
	});

	it('reveals the resource in a text editor and removes it from the menu of the card, which has no button of its own', async () => {
		const { container, onRevealInTextEditor, onRemoveResource } = renderTitleBar();

		expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();

		await pick(container, 'Reveal in Editor');
		await pick(container, 'Remove');

		expect(onRevealInTextEditor).toHaveBeenCalledWith({ line: 3, character: 0 });
		expect(onRemoveResource).toHaveBeenCalledWith(TREE.subject);
	});

	it('puts the usage count before the expander at the end of the title bar, the expander pointing up', () => {
		const { container } = renderTitleBar();
		const bar = container.querySelector('.resource-card-title-bar')!;

		expect(Array.from(bar.children).map(child => child.className.split(' ')[0])).toEqual(['type-icon', 'resource-card-iri', 'resource-card-title-end', 'icon-button']);
		expect(bar.querySelector('.card-expander vscode-icon')?.getAttribute('name')).toBe('chevron-up');
		expect(bar.querySelector('.resource-card-title-end > .card-usage')?.textContent).toBe('2 usages');
	});

	it('shows the usages of the resource by a click on its usage count, which does not toggle the card, and only reads where nothing shows them', async () => {
		const onShowUsages = vi.fn();
		const { container, onToggle } = renderTitleBar(TREE, { onShowUsages });

		await userEvent.click(within(container).getByRole('button', { name: 'Show 2 usages' }));

		expect(onShowUsages).toHaveBeenCalledWith(TREE.position);
		expect(onToggle).not.toHaveBeenCalled();

		cleanup();

		const readOnly = renderTitleBar(TREE).container;

		expect(within(readOnly).queryByRole('button', { name: 'Show 2 usages' })).toBeNull();
		expect(readOnly.querySelector('.card-usage')?.textContent).toBe('2 usages');
	});

	it('offers to expand and collapse all the nested cards in the menu, where the card has any', async () => {
		const onExpandNested = vi.fn();
		const onCollapseNested = vi.fn();

		renderWebview(
			<FormEditorContext.Provider value={{ readOnly: false, namespaces: [], languageTags: {} }}>
				<NestedTitleBar onExpandNested={onExpandNested} onCollapseNested={onCollapseNested} />
			</FormEditorContext.Provider>
		);

		const container = document.body;

		expect((await itemsOf(container))[0]).toEqual(['Collapse Ctrl+Shift+[', 'Expand All', 'Collapse All']);

		await pick(container, 'Expand All');
		await pick(container, 'Collapse All');

		expect(onExpandNested).toHaveBeenCalledTimes(1);
		expect(onCollapseNested).toHaveBeenCalledTimes(1);
	});

	it('removes nothing from a document that cannot be written, and still reveals the resource', async () => {
		const { container, onRevealInTextEditor, onRemoveResource } = renderTitleBar(TREE, { readOnly: true });

		expect((await itemsOf(container)).flat().filter(item => item.startsWith('Remove'))).toEqual([]);

		await pick(container, 'Reveal in Editor');

		expect(onRemoveResource).not.toHaveBeenCalled();
		expect(onRevealInTextEditor).toHaveBeenCalledTimes(1);
	});

	it('offers collapsing, copying the IRI of the card, revealing and removing it, in groups, and leaves out what it cannot do', async () => {
		const { container } = renderTitleBar();

		expect(await itemsOf(container)).toEqual([
			['Collapse Ctrl+Shift+['],
			['Copy IRI'],
			['Reveal in Editor'],
			['Remove Ctrl+Shift+K']
		]);
	});

	it('offers to open an IRI of the web in a browser, and no other IRI', async () => {
		const onOpenExternal = vi.fn();
		const { container } = renderTitleBar(TREE, { onOpenExternal });

		expect((await itemsOf(container))[2]).toEqual(['Reveal in Editor', 'Open in Browser']);

		await pick(container, 'Open in Browser');

		expect(onOpenExternal).toHaveBeenCalledWith(TREE.subject.value);

		cleanup();

		const urn = renderTitleBar({ ...TREE, subject: RdfDataFactory.namedNode('urn:x:tree') }, { onOpenExternal }).container;

		expect((await itemsOf(urn)).flat()).not.toContain('Open in Browser');
	});

	it('renames the resource in the field of the IRI of an expanded card, which neither toggles the card nor drags it', async () => {
		const { container, onToggle } = renderTitleBar(TREE, { onRenameResource: vi.fn() });
		const bar = container.querySelector<HTMLElement>('.resource-card-title-bar')!;
		const field = bar.querySelector<HTMLElement>('.resource-card-iri-field')!;

		await userEvent.click(field);

		expect(onToggle).not.toHaveBeenCalled();
		expect(bar.getAttribute('draggable')).toBe('false');
	});

	it('offers only to expand a collapsed blank node that is neither revealed nor written, and expands it from the menu', async () => {
		const { container, onToggle } = renderTitleBar({ ...TREE, subject: RdfDataFactory.blankNode('b1'), position: undefined }, { readOnly: true }, false);

		expect((await itemsOf(container)).flat()).toEqual(['Expand Ctrl+Shift+]']);

		await pick(container, 'Expand');

		expect(onToggle).toHaveBeenCalledTimes(1);
	});

	it('copies the IRI of the resource from the menu of the card', async () => {
		const writeText = vi.fn().mockResolvedValue(undefined);

		vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

		try {
			const { container } = renderTitleBar();

			await pick(container, 'Copy IRI');

			expect(writeText).toHaveBeenCalledWith(TREE.subject.value);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
