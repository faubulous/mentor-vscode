import { describe, expect, it } from 'vitest';
import { RDFS } from '@faubulous/mentor-rdf';
import { userEvent } from 'vitest/browser';
import { render, within } from '@testing-library/react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { TEST_NAMESPACES, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * Render the expanded, edited card of a resource of two types with a label, which titles it, and a
 * resource value.
 * @returns The row of the types, its box and the row of the resource value.
 */
async function renderCard(): Promise<{ row: HTMLElement; box: HTMLElement; other: HTMLElement }> {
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
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody])} expanded onToggle={() => undefined} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	await expect.poll(() => document.querySelector('.statement-line.is-types-row .resource-values')).not.toBeNull();

	const row = document.querySelector<HTMLElement>('.statement-line.is-types-row')!;

	return { row, box: row.querySelector<HTMLElement>('.resource-values')!, other: document.querySelector<HTMLElement>('[data-predicate$="part"]')! };
}

/**
 * The fill a cell of values shows: under the pointer, or with the focus.
 * @param box The box of values.
 * @returns The fill, empty at rest.
 */
function fillOf(box: HTMLElement): string {
	return getComputedStyle(box).getPropertyValue('--field-fill').trim();
}

describe('ResourceCard, the row of its types in a browser', () => {
	it('names the types type and aligns them with the values of the other rows, their box taking the value column, a click anywhere in it putting the caret into the input', async () => {
		const { row, box, other } = await renderCard();
		const leftOf = (element: Element | null): number => Math.round(element!.getBoundingClientRect().left);
		const rect = box.getBoundingClientRect();

		expect(row.querySelector('.statement-predicate')?.textContent).toBe('type');
		expect(leftOf(row.querySelector('.statement-predicate'))).toBe(leftOf(other.querySelector('.statement-predicate')));
		expect(leftOf(row.querySelector('.resource-value'))).toBe(leftOf(other.querySelector('.resource-value')));
		expect(Math.round(rect.right)).toBe(Math.round(other.querySelector('.resource-values')!.getBoundingClientRect().right));

		await userEvent.click(box, { position: { x: rect.width - 10, y: rect.height / 2 } });

		expect(document.activeElement?.classList.contains('input-field')).toBe(true);
		expect(box.contains(document.activeElement)).toBe(true);
	});

	it('shows that the types can be edited by a fill while pointed at, framed in the focus colour with the focus, and no hint', async () => {
		const { box } = await renderCard();
		const field = box.querySelector<HTMLElement>('.combobox > .input-field')!;

		expect(fillOf(box)).toBe('');
		expect(getComputedStyle(box).outlineStyle).toBe('none');
		expect((field as unknown as { placeholder: string }).placeholder).toBe('');

		await userEvent.hover(box);

		expect(fillOf(box)).toBe(getComputedStyle(box).getPropertyValue('--form-cell-hover').trim());

		await userEvent.click(box);

		expect(getComputedStyle(box).outlineStyle).toBe('solid');
		expect(fillOf(box)).toBe(getComputedStyle(box).getPropertyValue('--form-field-focus-background').trim());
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
});
