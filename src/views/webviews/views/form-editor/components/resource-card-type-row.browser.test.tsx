import { describe, expect, it, vi } from 'vitest';
import { RDFS } from '@faubulous/mentor-rdf';
import { userEvent } from 'vitest/browser';
import { render, within } from '@testing-library/react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { TEST_NAMESPACES, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * Render the expanded, edited card of a resource of two types with a label, which titles it, and a
 * resource value.
 * @returns The row of the types, the editor of its values, the row of the resource value and what
 * the card is toggled by.
 */
async function renderCard(): Promise<{ row: HTMLElement; box: HTMLElement; other: HTMLElement; onToggle: ReturnType<typeof vi.fn> }> {
	const onToggle = vi.fn();
	const cardBody = withAnchors(createTestCardBody([
		createProperty('rdf:type', [createIriView('ex:Tree', 'Tree'), createIriView('ex:Plant', 'Plant')]),
		createProperty('rdfs:label', [createLiteralView('Apple tree', 'en')]),
		createProperty('ex:part', [createIriView('ex:Leaf', 'Leaf')])
	]));
	const listItem = createResourceListItem('Tree', { subject: cardBody.subject, types: createTypePills('Tree', 'Plant'), usageCount: 3 });

	render(
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible', '--form-context-bar-height': '0px' } as React.CSSProperties}>
			<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(createEditingHostStub()), namespaces: NAMESPACES, languageTags: {}, resources: [], labelPredicates: [RdfDataFactory.namedNode(RDFS.label)] }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 760 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody])} expanded onToggle={onToggle} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	await expect.poll(() => document.querySelector('.statement-line.is-types-row .value-text-editor')).not.toBeNull();

	const row = document.querySelector<HTMLElement>('.statement-line.is-types-row')!;

	return { row, box: row.querySelector<HTMLElement>('.value-text-editor')!, other: document.querySelector<HTMLElement>('[data-predicate$="part"]')!, onToggle };
}

describe('ResourceCard, the row of its types in a browser', () => {
	it('names the types type in the title bar and aligns them with the values of the other rows, their text taking the value column up to the usages, a click anywhere in it putting the caret into it', async () => {
		const { row, box, other } = await renderCard();
		const leftOf = (element: Element | null): number => Math.round(element!.getBoundingClientRect().left);
		const rect = box.getBoundingClientRect();
		const titleEnd = document.querySelector('.resource-card-title-bar > .resource-card-title-end')!.getBoundingClientRect();

		expect(row.closest('.resource-card-title-bar')).not.toBeNull();
		expect(row.querySelector('.statement-predicate')?.textContent).toBe('type');
		expect(leftOf(row.querySelector('.statement-predicate'))).toBe(leftOf(other.querySelector('.statement-predicate')));
		expect(leftOf(box.querySelector('[data-iri]'))).toBe(leftOf(other.querySelector('.value-text-editor [data-iri]')));
		expect(Math.round(rect.right)).toBeLessThanOrEqual(Math.round(titleEnd.left));
		expect(Math.round(titleEnd.left - rect.right)).toBeLessThanOrEqual(16);

		await userEvent.click(box, { position: { x: rect.width - 10, y: rect.height / 2 } });

		expect(document.activeElement).toBe(box);
	});

	it('frames the line under the pointer without a fill, the line of the caret in the focus colour with the focus, and no hint', async () => {
		const { box } = await renderCard();
		const line = box.querySelector<HTMLElement>('.value-text-line')!;
		const background = getComputedStyle(line).backgroundColor;

		expect(getComputedStyle(line).borderTopColor).toBe('rgba(0, 0, 0, 0)');

		await userEvent.hover(box);

		const hoverFrame = getComputedStyle(line).borderTopColor;

		expect(getComputedStyle(line).backgroundColor).toBe(background);
		expect(hoverFrame).not.toBe('rgba(0, 0, 0, 0)');

		await userEvent.click(box);

		expect(line.classList.contains('is-current')).toBe(true);
		expect(getComputedStyle(line).borderTopColor).not.toBe('rgba(0, 0, 0, 0)');
		expect(getComputedStyle(line).borderTopColor).not.toBe(hoverFrame);
		expect(getComputedStyle(line, '::after').content).toBe('none');
	});
});

describe('ResourceCard, a type that is a blank node in a browser', () => {
	it('starts a new blank node among the types with [, as a nested card in the row of the types', async () => {
		const { row, box } = await renderCard();

		await userEvent.click(box);
		await userEvent.keyboard('{End}[[');

		await expect.poll(() => within(row).queryByRole('group', { name: 'New blank node' })).not.toBeNull();
		expect(box.textContent).toBe('Tree, Plant');
	});
});

describe('ResourceCard, the label it is titled by in a browser', () => {
	it('opens the annotation picker of the label under its annotation, which stays in its place while the picker has the focus', async () => {
		await renderCard();

		const row = document.querySelector<HTMLElement>('.statement-line.is-card-label')!;

		await userEvent.click(within(row).getByLabelText('Value 1'));

		const annotation = within(row).getByRole('button', { name: 'Language en, change' });
		const before = annotation.getBoundingClientRect();

		await userEvent.click(annotation);

		const picker = row.querySelector<HTMLElement>('.literal-annotation-picker')!.getBoundingClientRect();
		const after = annotation.getBoundingClientRect();

		expect(document.activeElement?.closest('.literal-annotation-picker')).not.toBeNull();
		expect(getComputedStyle(annotation).display).not.toBe('none');
		expect(after.right).toBeCloseTo(before.right, 0);
		expect(after.top).toBeCloseTo(before.top, 0);
		expect(picker.right).toBeCloseTo(after.right, 0);
		expect(picker.top).toBeGreaterThanOrEqual(after.bottom);
	});

	it('takes no input on the predicate of the row of the types in the title bar, a press on it being one on the title bar, which toggles the card', async () => {
		const { row, onToggle } = await renderCard();
		const predicate = row.querySelector<HTMLElement>('.statement-predicate')!;
		const titleBar = row.closest<HTMLElement>('.resource-card-title-bar')!;
		const rect = predicate.getBoundingClientRect();

		expect(predicate.hasAttribute('tabindex')).toBe(false);
		expect(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)).toBe(titleBar);
		expect(getComputedStyle(titleBar).cursor).toBe('pointer');
		expect(titleBar.draggable).toBe(false);

		await userEvent.click(titleBar, { position: { x: rect.left - titleBar.getBoundingClientRect().left + 4, y: rect.top - titleBar.getBoundingClientRect().top + rect.height / 2 } });

		expect(onToggle).toHaveBeenCalledTimes(1);
		expect(document.activeElement).toBe(within(titleBar).getByRole('button', { name: 'Collapse' }));
	});

	it('walks from the expander into the values of the types by Ctrl+→ and Ctrl+↓, on to the rows of the card and back', async () => {
		const { box } = await renderCard();
		const expander = document.querySelector<HTMLElement>('.resource-card-title-bar .resource-card-chevron')!;
		const label = document.querySelector<HTMLElement>('[data-predicate$="label"] .literal-field-input')!;

		expander.focus();
		await runCommand('focusNextCell');

		expect(document.activeElement).toBe(box);

		await runCommand('focusPreviousCell');

		expect(document.activeElement).toBe(expander);

		await runCommand('focusNextRow');

		expect(document.activeElement).toBe(box);

		await runCommand('focusNextRow');

		expect(document.activeElement).toBe(label);

		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(box);

		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(expander);
	});
});
