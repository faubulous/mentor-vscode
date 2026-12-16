import { describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

/**
 * The statements of the card: a type and more rows than the view holds.
 */
const CARD_BODY = withAnchors(createTestCardBody([
	createProperty('rdf:type', [createIriView('ex:Tree', 'Tree')]),
	...Array.from({ length: 20 }, (_, index) => createProperty(`ex:p${index}`, [createLiteralView(`Value ${index}`)]))
]));

/**
 * Render a card, taller than the view it scrolls in while expanded, below a little room.
 * @param expanded Whether the card is expanded.
 * @returns The element the card scrolls in.
 */
function renderScrolledCard(expanded = true): HTMLElement {
	const listItem = createResourceListItem('Tree', { subject: CARD_BODY.subject });

	render(
		<div className="form-editor" style={{ height: 300, overflow: 'auto' }}>
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 600, marginTop: 40 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([CARD_BODY])} expanded={expanded} onToggle={() => undefined} />
						<div style={{ height: 1000 }} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	return document.querySelector<HTMLElement>('.form-editor')!;
}

describe('ResourceCardTitleBar, scrolled in a browser', () => {
	it('keeps the row of the types of an expanded card in view in its title bar as it scrolls, and its IRI in the footer at the bottom of the view', async () => {
		const scrollElement = renderScrolledCard();

		await vi.waitFor(() => expect(document.querySelector('.resource-card-title-bar > .resource-card-type-slot > .statement-line.is-types-row')).not.toBeNull());

		const titleBar = document.querySelector<HTMLElement>('.resource-card-title-bar')!;
		const typeRow = titleBar.querySelector<HTMLElement>('.is-types-row')!;
		const footer = document.querySelector<HTMLElement>('.resource-card-footer')!;
		const view = scrollElement.getBoundingClientRect();

		expect(footer.querySelector('.resource-card-iri')).not.toBeNull();
		expect(footer.getBoundingClientRect().bottom).toBe(view.bottom);

		scrollElement.scrollTop = 200;

		await vi.waitFor(() => expect(titleBar.getBoundingClientRect().top).toBe(view.top + 30));

		expect(typeRow.getBoundingClientRect().top).toBeGreaterThanOrEqual(titleBar.getBoundingClientRect().top);
		expect(typeRow.getBoundingClientRect().bottom).toBeLessThanOrEqual(titleBar.getBoundingClientRect().bottom);
		expect(footer.getBoundingClientRect().bottom).toBe(view.bottom);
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
		expect(collapsedTitleBar.getBoundingClientRect().top).toBe(card.getBoundingClientRect().top + card.clientTop);

		scrollElement.scrollTop = 30;

		expect(collapsedTitleBar.getBoundingClientRect().top).toBe(card.getBoundingClientRect().top + card.clientTop);
	});
});
