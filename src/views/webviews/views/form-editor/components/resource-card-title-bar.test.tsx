// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { chooseMenuItem, renderWebview } from '@src/utilities/mocks/webview-test-utils';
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
	const onUnpinAll = vi.fn();
	const onToggle = vi.fn();
	const onToggleNested = vi.fn();

	const { container } = renderWebview(
		<FormEditorContext.Provider value={{ readOnly: false, namespaces: [], languageTags: {}, pinScopes: ['user', 'workspace'], onRevealInTextEditor, onRemoveResource, onUnpinAll, ...context }}>
			<TitleBar cardHeader={listItem} expanded={expanded} nestedCollapsed={false} onToggle={onToggle} onToggleNested={onToggleNested} labelled />
		</FormEditorContext.Provider>
	);

	return { container, onRevealInTextEditor, onRemoveResource, onUnpinAll, onToggle, onToggleNested };
}

/**
 * The title bar with a menu of its own, as the card gives it one.
 * @param props The title bar but its menu and the actions of the card.
 * @returns The title bar.
 */
function TitleBar(props: Omit<ResourceCardTitleBarProps, 'menu' | 'actions'>): React.JSX.Element {
	const menu = useMenu();

	return <ResourceCardTitleBar {...props} actions={{}} menu={menu} />;
}

/**
 * Choose an item of the ⋯ menu.
 * @param container The element the title bar is rendered in.
 * @param item The name of the item.
 */
async function pick(container: HTMLElement, item: string): Promise<void> {
	await chooseMenuItem(container.querySelector<HTMLElement>('.resource-card-menu > .icon-button')!, item);
}

/**
 * The items of the ⋯ menu by group, each by its name, its key after it and `(disabled)` where it
 * cannot be chosen; the menu is opened to read them and closed again.
 * @param container The element the title bar is rendered in.
 * @returns The groups of items.
 */
async function itemsOf(container: HTMLElement): Promise<string[][]> {
	await act(async () => {
		fireEvent.click(container.querySelector<HTMLElement>('.resource-card-menu > .icon-button')!);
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
	it('toggles the card from the chevron, folds the nested cards and shows the usage count', async () => {
		const { onToggle, onToggleNested } = renderTitleBar();

		await userEvent.click(screen.getByRole('button', { name: 'Collapse' }));
		await userEvent.click(screen.getByRole('button', { name: 'Collapse all nested' }));

		expect(onToggle).toHaveBeenCalledTimes(1);
		expect(onToggleNested).toHaveBeenCalledTimes(1);
		expect(screen.getByTitle('2 usages').textContent).toBe('2 usages');
	});

	it('leads a collapsed card with the types as pills, and names the resource after them where it is labelled', () => {
		const { container } = renderTitleBar(TREE, {}, false);
		const bar = container.querySelector<HTMLElement>('.resource-card-title-bar')!;
		const types = within(bar).getByRole('group', { name: 'Types' });

		expect(Array.from(bar.children).map(child => child.className.split(' ')[0])).toEqual(['icon-button', 'resource-card-types', 'resource-card-label', 'card-usage', 'resource-card-tools']);
		expect(bar.querySelector('.resource-card-label')?.textContent).toBe(TREE.label);
		expect(Array.from(types.querySelectorAll('.value-pill')).map(pill => pill.textContent)).toEqual(['Tree', 'Plant']);
		expect(bar.querySelector('.resource-card-kind-chip')).toBeNull();
		expect(screen.queryByRole('button', { name: /all nested/ })).toBeNull();
	});

	it('shows the kind of a resource without a type as a chip alone in the place of the types', () => {
		const { container } = renderTitleBar({ ...TREE, types: undefined }, {}, false);

		expect(container.querySelector('.resource-card-types > .resource-card-kind-chip .value-ring')?.getAttribute('data-icon')).toBe(TREE.iconName);
	});

	it('shows the IRI by its prefixed name in place of the types in the header of an expanded card, whose statements lead with the row of its types, and no IRI while collapsed', () => {
		const { container } = renderTitleBar(TREE, { readOnly: true });

		expect(container.querySelector('.resource-card-types .value-pill')).toBeNull();
		expect(container.querySelector('.resource-card-types > .resource-card-iri')?.textContent).toBe(TREE.prefixedName);
		expect(container.querySelector('.resource-card-types > .resource-card-iri')?.getAttribute('title')).toBe(TREE.subject.value);
		expect(container.querySelector('.resource-card-label')).toBeNull();

		cleanup();

		const collapsed = renderTitleBar(TREE, {}, false).container;

		expect(collapsed.querySelector('.resource-card-iri')).toBeNull();
	});

	it('expands a collapsed card on a click anywhere on its header but its buttons', async () => {
		const { container, onToggle } = renderTitleBar(TREE, {}, false);

		await userEvent.click(container.querySelector<HTMLElement>('.resource-card-types')!);
		await userEvent.click(screen.getByRole('button', { name: 'More actions' }));

		expect(onToggle).toHaveBeenCalledTimes(1);
	});

	it('reveals the resource in a text editor and removes it from the ⋯ menu', async () => {
		const { container, onRevealInTextEditor, onRemoveResource } = renderTitleBar();

		expect(screen.getByRole('button', { name: 'More actions' })).toBeTruthy();

		await pick(container, 'Reveal in Editor');
		await pick(container, 'Remove resource');

		expect(onRevealInTextEditor).toHaveBeenCalledWith({ line: 3, character: 0 });
		expect(onRemoveResource).toHaveBeenCalledWith(TREE.subject);
	});

	it('puts the usage count before the buttons of the card, the one that folds the nested cards and the menu', () => {
		const { container } = renderTitleBar();
		const bar = container.querySelector('.resource-card-title-bar')!;

		expect(Array.from(bar.children).map(child => child.getAttribute('aria-label') ?? child.className.split(' ')[0])).toEqual(['Collapse', 'resource-card-types', 'card-usage', 'Collapse all nested', 'resource-card-tools']);
	});

	it('removes nothing from a document that cannot be written, and still reveals the resource', async () => {
		const { container, onRevealInTextEditor, onRemoveResource } = renderTitleBar(TREE, { readOnly: true });

		expect((await itemsOf(container)).flat()).toContain('Remove resource Ctrl+Shift+K (disabled)');

		await pick(container, 'Reveal in Editor');

		expect(onRemoveResource).not.toHaveBeenCalled();
		expect(onRevealInTextEditor).toHaveBeenCalledTimes(1);
	});

	it('offers what the card does with its place, collapsing it, revealing it, copying its IRI by its prefixed name and removing it, in groups', async () => {
		const { container } = renderTitleBar();

		expect(await itemsOf(container)).toEqual([
			['Add property Ctrl+Enter (disabled)', 'Insert resource above (disabled)', 'Insert resource below (disabled)', 'Add comment above Ctrl+/ (disabled)'],
			['Collapse Ctrl+Shift+[', 'Move up Alt+↑ (disabled)', 'Move down Alt+↓ (disabled)'],
			['Reveal in Editor', 'Copy IRI ex:Tree'],
			['Remove resource Ctrl+Shift+K']
		]);
	});

	it('offers only to expand a collapsed blank node that is neither revealed nor written, and expands it from the menu', async () => {
		const { container, onToggle } = renderTitleBar({ ...TREE, subject: RdfDataFactory.blankNode('b1'), position: undefined }, { readOnly: true }, false);

		expect((await itemsOf(container)).flat().filter(item => !item.endsWith('(disabled)'))).toEqual(['Expand Ctrl+Shift+]']);

		await pick(container, 'Expand');

		expect(onToggle).toHaveBeenCalledTimes(1);
	});

	it('copies the IRI of the resource from the ⋯ menu', async () => {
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

	it('unpins all while a property is pinned in a scope that can be written', async () => {
		const pins = [{ predicate: RdfDataFactory.namedNode('http://x/p'), scope: 'workspace' as const }];
		const { container, onUnpinAll } = renderTitleBar({ ...TREE, pins });

		await pick(container, 'Unpin All');

		expect((await itemsOf(container)).flat()).toContain('Unpin All');
		expect(onUnpinAll).toHaveBeenCalledWith(TREE.subject);
	});

	it('offers no Unpin All while the pins are only in a scope that cannot be written', async () => {
		const pins = [{ predicate: RdfDataFactory.namedNode('http://x/p'), scope: 'workspace' as const }];
		const { container } = renderTitleBar({ ...TREE, pins }, { pinScopes: ['user'] });

		expect((await itemsOf(container)).flat()).not.toContain('Unpin All');
	});
});
