import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from '@testing-library/react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { TEST_NAMESPACES, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * Render the expanded, edited card of a resource of two types.
 * @returns The box of the types in the title bar and the title bar.
 */
async function renderCard(): Promise<{ box: HTMLElement; titleBar: HTMLElement }> {
	const cardBody = withAnchors(createTestCardBody([
		createProperty('rdf:type', [createIriView('ex:Tree', 'Tree'), createIriView('ex:Plant', 'Plant')]),
		createProperty('rdfs:label', [createLiteralView('Apple tree', 'en')])
	]));
	const listItem = createResourceListItem('Tree', { subject: cardBody.subject, types: createTypePills('Tree', 'Plant'), pins: [], usageCount: 3 });

	render(
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible', '--form-context-bar-height': '0px', '--form-toolbar-height': '0px' } as React.CSSProperties}>
			<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(createEditingHostStub()), namespaces: NAMESPACES, languageTags: {}, resources: [] }}>
				<div className="form-block is-resource" style={{ width: 760 }}>
					<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody])} expanded onToggle={() => undefined} />
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	const titleBar = document.querySelector<HTMLElement>('.resource-card-title-bar')!;

	await expect.poll(() => titleBar.querySelector('.resource-values')).not.toBeNull();

	return { box: titleBar.querySelector<HTMLElement>('.resource-values')!, titleBar };
}

/**
 * The colour of the underline the box of the types paints.
 * @param box The box.
 * @returns The colour.
 */
function underlineOf(box: HTMLElement): string {
	return getComputedStyle(box).getPropertyValue('--underline-color').trim();
}

describe('ResourceCardTitleBar, its types in a browser', () => {
	it('gives the box of the types the room of the title bar up to the usages, a click anywhere in it putting the caret into the input', async () => {
		const { box, titleBar } = await renderCard();
		const usages = titleBar.querySelector<HTMLElement>('.card-usage')!.getBoundingClientRect();
		const rect = box.getBoundingClientRect();

		expect(usages.left - rect.right).toBeLessThan(40);

		await userEvent.click(box, { position: { x: rect.width - 10, y: rect.height / 2 } });

		expect(document.activeElement?.classList.contains('input-field')).toBe(true);
		expect(box.contains(document.activeElement)).toBe(true);
	});

	it('shows that the types can be edited: an underline and the placeholder of the input while pointed at, the underline in the accent with the focus', async () => {
		const { box } = await renderCard();
		const field = box.querySelector<HTMLElement>('.input-field')!;

		expect(underlineOf(box)).toBe('transparent');
		expect(getComputedStyle(field).getPropertyValue('--vscode-input-placeholderForeground').trim()).toBe('transparent');
		expect((field as unknown as { placeholder: string }).placeholder).toBe('Add type');

		await userEvent.hover(box);

		expect(underlineOf(box)).not.toBe('transparent');
		expect(getComputedStyle(field).getPropertyValue('--vscode-input-placeholderForeground').trim()).not.toBe('transparent');

		const hovered = underlineOf(box);

		await userEvent.click(box);

		expect(underlineOf(box)).not.toBe(hovered);
		expect(getComputedStyle(box).getPropertyValue('--underline-width').trim()).toBe('2px');
	});
});
