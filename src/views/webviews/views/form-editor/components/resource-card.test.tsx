// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { chooseContextMenuItem, renderWebview, runCommand } from '@src/utilities/mocks/webview-test-utils';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { RDFS } from '@faubulous/mentor-rdf';
import { createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const TREE = createResourceListItem('Tree', { label: 'Apple tree', description: 'A tree bearing apples', typeIri: 'http://x/Class', typeLabel: 'Class', types: createTypePills('Class'), usageCount: 1, position: { line: 4, character: 0 } });

/**
 * Render a card within a context.
 */
function renderCard(context: Partial<FormEditorContextValue> = {}, expanded = false, listItem = TREE, writing = false) {
	const onToggle = vi.fn();
	const dataService = createResourceDataServiceStub([createTestCardBody([createProperty('rdfs:label', [createLiteralView('Apple tree')]), createProperty('ex:p', [createIriView('ex:A', 'A')])])].map(cardBody => withAnchors({ ...cardBody, subject: listItem.subject })));
	const result = renderWebview(
		<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {}, labelPredicates: [RdfDataFactory.namedNode(RDFS.label)], ...context }}>
			<ResourceCard cardHeader={listItem} dataService={dataService} expanded={expanded} writing={writing} onToggle={onToggle} />
		</FormEditorContext.Provider>
	);

	return { ...result, onToggle, dataService };
}

describe('ResourceCard', () => {
	it('is a collapsed card of a header with the icon of its types, the label after it and the usage count, the description under it as text, and no IRI', () => {
		const { container } = renderCard();
		const titleBar = container.querySelector<HTMLElement>('.resource-card-title-bar')!;

		expect(container.querySelector('.resource-card')?.firstElementChild).toBe(titleBar);
		expect(container.querySelector('.resource-card-iri')).toBeNull();
		expect(within(titleBar).getByRole('img', { name: 'Class' }).classList.contains('type-icon')).toBe(true);
		expect(within(titleBar).getByText('Apple tree').closest('.resource-card-label')?.previousElementSibling?.classList.contains('type-icon')).toBe(true);
		expect(container.querySelector('.resource-card-heading')).toBeNull();
		expect(within(titleBar).getByTitle('1 usage').classList.contains('card-usage')).toBe(true);
		expect(within(titleBar).getByRole('button', { name: 'Expand' }).getAttribute('aria-expanded')).toBe('false');
		expect(within(titleBar).queryByRole('button', { name: /all nested/ })).toBeNull();
		expect(titleBar.nextElementSibling?.classList.contains('resource-card-definition')).toBe(true);
		expect(titleBar.nextElementSibling?.textContent).toBe('A tree bearing apples');
		expect(within(titleBar).queryByText('A tree bearing apples')).toBeNull();
	});

	it('asks for no statements of a collapsed card, as its description comes with the list', () => {
		const { dataService } = renderCard();

		expect(dataService.requested).toEqual([]);
	});

	it('shows nothing under the title bar of a collapsed card of a resource without a description', () => {
		const { container } = renderCard({}, false, { ...TREE, description: undefined });

		expect(container.querySelector('.resource-card-title-bar')?.nextElementSibling).toBeNull();
	});

	it('marks the matches of the filter in the description of a collapsed card', () => {
		const { container } = renderCard({ filterText: 'bearing' });

		expect(container.querySelector('.resource-card-definition .filter-match')?.textContent).toBe('bearing');
	});

	it('shows the description of an expanded card only in its rows, not under its title bar', () => {
		const { container } = renderCard({}, true);

		expect(container.querySelector('.resource-card-definition')).toBeNull();
	});

	it('names every type of a collapsed card in its icon, and reveals it in the editor from its menu', async () => {
		const onRevealInTextEditor = vi.fn();
		const { container } = renderCard({ onRevealInTextEditor }, false, { ...TREE, types: createTypePills('Class', 'Named individual') });

		expect(container.querySelector('.resource-card-title-bar .type-icon')?.getAttribute('aria-label')).toBe('Class, Named individual');

		await chooseContextMenuItem(container.querySelector<HTMLElement>('.resource-card-title-bar')!, 'Reveal in Editor');

		expect(onRevealInTextEditor).toHaveBeenCalledWith({ line: 4, character: 0 });
	});

	it('shows one line while collapsed in the one-line view: the description muted after the label, not under it', () => {
		const { container, dataService } = renderCard({ oneLine: true });
		const titleBar = container.querySelector<HTMLElement>('.resource-card-title-bar')!;

		expect(container.querySelector('.resource-card')?.classList.contains('is-one-line')).toBe(true);
		expect(within(titleBar).getByText('A tree bearing apples').previousElementSibling?.classList.contains('resource-card-label')).toBe(true);
		expect(container.querySelector('.resource-card-definition')).toBeNull();
		expect(dataService.requested).toEqual([]);
	});

	it('shows the full card once expanded in the one-line view', () => {
		const { container } = renderCard({ oneLine: true }, true);

		expect(container.querySelector('.resource-card')?.classList.contains('is-one-line')).toBe(false);
		expect(container.querySelector('.resource-card-description')).toBeNull();
		expect(container.querySelector('.resource-card-body')).not.toBeNull();
	});

	it('dims a resource without a stated label and marks the match of the filter in it', () => {
		renderCard({ filterText: 'apple' }, false, { ...TREE, hasLabel: false });

		expect(screen.getByText('Apple', { selector: 'mark' }).closest('.resource-card-label')?.classList.contains('is-unnamed')).toBe(true);
	});

	it('expands from its header, with the pointer, and from its expander, with the keyboard too', async () => {
		const { container, onToggle } = renderCard();
		const chevron = screen.getByRole('button', { name: 'Expand' });

		await userEvent.click(container.querySelector<HTMLElement>('.resource-card-label')!);
		chevron.focus();
		await userEvent.keyboard('{Enter}');
		await userEvent.click(chevron);

		expect(onToggle).toHaveBeenCalledTimes(3);
		expect(onToggle).toHaveBeenCalledWith(TREE.subject);
	});

	it('names an expanded card by its IRI in its title bar, its types and its label rows of the list, with no footer, and its expander collapses the card', async () => {
		const { container, onToggle } = renderCard({}, true);
		const labelRow = screen.getByRole('group', { name: 'rdfs:label' });

		expect(container.querySelector('.resource-card-title-bar > .resource-card-iri')?.getAttribute('title')).toBe(TREE.subject.value);
		expect(container.querySelector('.resource-card-title-bar > .resource-card-label')).toBeNull();
		expect(container.querySelector('.resource-card-title-bar .statement-line')).toBeNull();
		expect(container.querySelector('.resource-card-body .statement-list > .statement-line')?.classList.contains('is-types-row')).toBe(true);
		expect(labelRow.textContent).toContain('Apple tree');
		expect(container.querySelector('.resource-card-title-bar .card-usage')?.textContent).toBe('1 usage');
		expect(container.querySelector('.resource-card-footer')).toBeNull();

		await userEvent.click(screen.getByRole('button', { name: 'Collapse' }));

		expect(onToggle).toHaveBeenCalledWith(TREE.subject);
	});

	it('offers neither Expand All nor Collapse All in the menu of an expanded card without nested cards, and no button for them', async () => {
		const { container } = renderCard({}, true);

		expect(screen.queryByRole('button', { name: /all nested/ })).toBeNull();

		await act(async () => fireEvent.contextMenu(container.querySelector<HTMLElement>('.resource-card-title-bar')!));

		const menu = document.querySelector<HTMLElement>('.form-menu')!;

		expect(within(menu).queryByRole('menuitem', { name: 'Expand All', hidden: true })).toBeNull();
		expect(within(menu).queryByRole('menuitem', { name: 'Collapse All', hidden: true })).toBeNull();
	});

	it('leaves out the description, the usage count and Reveal in Editor of a resource without them', async () => {
		const { container } = renderCard({ onRevealInTextEditor: vi.fn() }, false, createResourceListItem('Bare'));

		expect(container.querySelector('.resource-card-description')).toBeNull();
		expect(container.querySelector('.card-usage')).toBeNull();

		await act(async () => fireEvent.contextMenu(container.querySelector<HTMLElement>('.resource-card-title-bar')!));

		expect(within(document.querySelector<HTMLElement>('.form-menu')!).queryByRole('menuitem', { name: 'Reveal in Editor', hidden: true })).toBeNull();
	});

	it('opens its menu on a right-click on the card, and leaves a right-click in a row to the menu of the row', async () => {
		const { container } = renderCard({ readOnly: false, editing: new EditingController(createEditingHostStub()) }, true);
		const row = Array.from(container.querySelectorAll<HTMLElement>('.statement-line')).find(line => line.querySelector('.row-handle > .row-grip'))!;

		await act(async () => fireEvent.contextMenu(row));

		expect(Array.from(document.querySelectorAll('.form-menu')).map(menu => menu.getAttribute('aria-label'))).toEqual([`Actions for ${row.getAttribute('aria-label')}`]);

		await act(async () => fireEvent.contextMenu(container.querySelector('.resource-card-title-bar')!));

		expect(Array.from(document.querySelectorAll('.form-menu')).map(menu => menu.getAttribute('aria-label'))).toEqual(['Actions for the resource']);
	});

	it('opens its menu at the pointer on a right-click, and under its expander by its command, without a button of its own', async () => {
		const { container } = renderCard({ readOnly: false }, true);
		const expander = screen.getByRole('button', { name: 'Collapse' });
		const menu = (): HTMLElement | null => document.querySelector<HTMLElement>('.form-menu');

		expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();

		await act(async () => fireEvent.contextMenu(container.querySelector('.resource-card-title-bar')!, { clientX: 40, clientY: 25 }));

		expect(menu()?.style.left).toBe('40px');
		expect(menu()?.style.top).toBe('25px');

		await act(async () => fireEvent.keyDown(menu()!, { key: 'Escape' }));
		await runCommand('openMenu', expander);

		expect(menu()?.classList.contains('is-at-point')).toBe(false);
		expect(menu()?.style.left).toBe('');
	});

	it('removes the card by its command from its title bar, and the row instead from a row', async () => {
		const onRemoveResource = vi.fn();
		const { container } = renderCard({ readOnly: false, onRemoveResource }, true);

		await runCommand('remove', container.querySelector('.resource-card-title-bar button'));
		await runCommand('remove', container.querySelector('.statement-line'));

		expect(onRemoveResource.mock.calls).toEqual([[TREE.subject]]);
	});

	it('marks the revealed card', () => {
		const { container } = renderCard({ revealedResource: TREE.subject });

		expect(container.querySelector('.resource-card')?.classList.contains('is-revealed')).toBe(true);
	});

	it('keeps the statements of a collapsed card mounted, hidden, while their writes are not done', () => {
		const { container } = renderCard({}, false, TREE, true);
		const list = container.querySelector('.statement-list');

		expect(list).not.toBeNull();
		expect(list?.parentElement?.hidden).toBe(true);
	});

	it('shows no statements in a collapsed card without writes', () => {
		const { container } = renderCard();

		expect(container.querySelector('.statement-list')).toBeNull();
	});

	it('collapses by its command from anywhere in it, moving the focus to its chevron, which is a Tab stop only while the card is collapsed', async () => {
		const { container, onToggle } = renderCard({}, true);

		expect(within(container.querySelector<HTMLElement>('.resource-card-title-bar')!).getByRole('button', { name: 'Collapse' }).tabIndex).toBe(-1);

		await runCommand('collapseCard', container.querySelector('.statement-line'));

		expect(onToggle).toHaveBeenCalledWith(TREE.subject);
		expect(document.activeElement).toBe(container.querySelector('.resource-card-chevron'));
	});

	it('stops Tab of a collapsed card at its chevron only', () => {
		const { container } = renderCard();
		const stops = Array.from(container.querySelectorAll<HTMLElement>('button, [tabindex]')).filter(element => element.tabIndex >= 0);

		expect(stops).toEqual([container.querySelector('.resource-card-chevron')]);
	});
});
