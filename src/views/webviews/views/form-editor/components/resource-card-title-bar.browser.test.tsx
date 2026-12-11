import { describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

/**
 * Render a card, taller than the view it scrolls in while expanded, below a little room.
 * @param expanded Whether the card is expanded.
 * @returns The element the card scrolls in.
 */
function renderScrolledCard(expanded = true): HTMLElement {
	const listItem = createResourceListItem('Tree');

	render(
		<div className="form-editor" style={{ height: 300, overflow: 'auto' }}>
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 600, marginTop: 40 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub()} expanded={expanded} onToggle={() => undefined} />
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

	it('keeps the title bar of an expanded card in view as it scrolls, and lets that of a collapsed card scroll with its box', () => {
		renderScrolledCard();

		const titleBar = document.querySelector<HTMLElement>('.resource-card-title-bar')!;

		expect(getComputedStyle(titleBar).position).toBe('sticky');

		cleanup();

		const scrollElement = renderScrolledCard(false);
		const card = document.querySelector<HTMLElement>('.resource-card')!;
		const collapsedTitleBar = document.querySelector<HTMLElement>('.resource-card-title-bar')!;

		expect(getComputedStyle(collapsedTitleBar).position).toBe('relative');
		expect(collapsedTitleBar.getBoundingClientRect().top).toBe(card.getBoundingClientRect().top);

		scrollElement.scrollTop = 30;

		expect(collapsedTitleBar.getBoundingClientRect().top).toBe(card.getBoundingClientRect().top);
	});
});
