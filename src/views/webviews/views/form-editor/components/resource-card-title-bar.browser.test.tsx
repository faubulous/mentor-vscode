import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

/**
 * Render an expanded card, taller than the view it scrolls in, below a little room.
 * @returns The element the card scrolls in.
 */
function renderScrolledCard(): HTMLElement {
	const listItem = createResourceListItem('Tree');

	render(
		<div className="form-editor" style={{ height: 300, overflow: 'auto' }}>
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 600, marginTop: 40 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub()} expanded onToggle={() => undefined} />
						<div style={{ height: 1000 }} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	return document.querySelector<HTMLElement>('.form-editor')!;
}

describe('ResourceCardTitleBar, scrolled in a browser', () => {
	it('shows the label of an expanded card after its IRI only while its title bar is stuck to the top of the view', async () => {
		const scrollElement = renderScrolledCard();
		const label = (): HTMLElement => document.querySelector<HTMLElement>('.resource-card-title-bar > .resource-card-iri + .resource-card-label')!;

		expect(label().textContent).toBe('Tree');
		expect(getComputedStyle(label()).display).toBe('none');

		scrollElement.scrollTop = 200;

		await vi.waitFor(() => expect(getComputedStyle(label()).display).not.toBe('none'));

		scrollElement.scrollTop = 0;

		await vi.waitFor(() => expect(getComputedStyle(label()).display).toBe('none'));
	});
});
