import { describe, expect, it, vi } from 'vitest';
import { RDF, RDFS } from '@faubulous/mentor-rdf';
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
 * Groups of the label, of the type and of the rest, in that order.
 */
const GROUPS = [
	{ name: 'Naming', predicates: [RDFS.label] },
	{ name: 'Logic', predicates: [RDF.type] },
	{ name: 'Properties', predicates: [] }
];

/**
 * Render the expanded, edited card of a resource of two types with a label, which titles it, and a
 * resource value, the rows sorted into groups of the label, of the type and of the rest.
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
			<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(createEditingHostStub()), namespaces: NAMESPACES, languageTags: {}, resources: [], labelPredicates: [RdfDataFactory.namedNode(RDFS.label)], propertyGroups: GROUPS }}>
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
	it('names the types type in their group under the label and aligns them with the values of the other rows, a click anywhere in their text putting the caret into it', async () => {
		const { row, box, other } = await renderCard();
		const leftOf = (element: Element | null): number => Math.round(element!.getBoundingClientRect().left);
		const rect = box.getBoundingClientRect();

		expect(row.closest('.resource-card-title-bar')).toBeNull();
		expect(row.querySelector('.statement-predicate')?.textContent).toBe('type');
		expect(leftOf(row.querySelector('.statement-predicate'))).toBe(leftOf(other.querySelector('.statement-predicate')));
		expect(leftOf(box.querySelector('[data-iri]'))).toBe(leftOf(other.querySelector('.value-text-editor [data-iri]')));

		await userEvent.click(box, { position: { x: rect.width - 10, y: rect.height / 2 } });

		expect(document.activeElement).toBe(box);
	});

	it('sets the groups of the rows apart by a hairline in the shade of the edge of the card in the middle of the room between them, the label leading the card, the types the group under it and the rest the last group', async () => {
		const { row, other } = await renderCard();
		const label = document.querySelector<HTMLElement>('.statement-line.is-card-label')!;
		const rows = Array.from(document.querySelectorAll<HTMLElement>('.resource-card-body .statement-list > .statement-line'));
		const gap = row.getBoundingClientRect().top - label.getBoundingClientRect().bottom;
		const hairline = getComputedStyle(row, '::before');

		expect(rows).toEqual([label, row, other]);
		expect(gap).toBeGreaterThan(4);
		expect(other.getBoundingClientRect().top - row.getBoundingClientRect().bottom).toBeCloseTo(gap, 0);
		expect(hairline.borderTopStyle).toBe('solid');
		expect(hairline.borderTopWidth).toBe('1px');
		expect(hairline.borderTopColor).toBe(getComputedStyle(row.closest('.resource-card')!).borderTopColor);
		expect(-2 * parseFloat(hairline.top)).toBeCloseTo(gap, 0);
		expect(getComputedStyle(label, '::before').content).toBe('none');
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

	it('names an expanded card by its IRI in its title bar, muted, and shows its label in its row in the size of that name, standing out from it, in the weight of the other rows', async () => {
		const { other } = await renderCard();
		const name = document.querySelector<HTMLElement>('.resource-card-title-bar > .resource-card-iri')!;
		const text = document.querySelector<HTMLElement>('.statement-line.is-card-label .literal-field-text')!;

		expect(name.textContent).toBe('ex:Tree');
		expect(getComputedStyle(text).fontSize).toBe(getComputedStyle(name).fontSize);
		expect(getComputedStyle(text).color).not.toBe(getComputedStyle(name).color);
		expect(getComputedStyle(text).fontWeight).toBe(getComputedStyle(other.querySelector('.statement-predicate')!).fontWeight);
	});

	it('walks from the expander into the label by Ctrl+↓, on through the types to the rows of the other groups and back', async () => {
		const { box, other } = await renderCard();
		const expander = document.querySelector<HTMLElement>('.resource-card-title-bar .resource-card-chevron')!;
		const label = document.querySelector<HTMLElement>('[data-predicate$="label"] .literal-field-input')!;

		expander.focus();
		await runCommand('focusNextRow');

		expect(document.activeElement).toBe(label);

		await runCommand('focusNextRow');

		expect(document.activeElement).toBe(box);

		await runCommand('focusNextRow');

		expect(other.contains(document.activeElement)).toBe(true);

		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(box);

		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(label);

		await runCommand('focusPreviousRow');

		expect(document.activeElement).toBe(expander);
	});
});
