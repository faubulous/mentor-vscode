import { describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

/**
 * Render a collapsed card of a resource with the given description, or none.
 * @param description The text of the description, if the resource has one.
 */
function renderCard(description: string | undefined): void {
	const listItem = createResourceListItem('Tree', { description });

	render(
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible' }}>
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 600 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub()} expanded={false} onToggle={() => undefined} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);
}

describe('ResourceCard, its description in a browser', () => {
	it('shows the description under the label on the text edge, with no rule under the title bar, and nothing for a card without one', () => {
		renderCard('A tree bearing apples');

		const definition = document.querySelector<HTMLElement>('.resource-card-title-bar + .resource-card-definition')!;
		const label = document.querySelector<HTMLElement>('.resource-card-label')!;

		expect(definition.textContent).toBe('A tree bearing apples');
		expect(getComputedStyle(document.querySelector('.resource-card-title-bar')!).borderBottomWidth).toBe('0px');
		expect(Math.round(definition.getBoundingClientRect().left + parseFloat(getComputedStyle(definition).paddingLeft) - definition.closest('.resource-card')!.getBoundingClientRect().left)).toBe(40);
		expect(Math.round(definition.getBoundingClientRect().left + parseFloat(getComputedStyle(definition).paddingLeft))).toBe(Math.round(label.closest('.resource-card-title-bar')!.querySelector('.type-tile')!.getBoundingClientRect().left));

		cleanup();
		renderCard(undefined);

		expect(document.querySelector('.resource-card-title-bar')?.nextElementSibling).toBeNull();
	});
});
