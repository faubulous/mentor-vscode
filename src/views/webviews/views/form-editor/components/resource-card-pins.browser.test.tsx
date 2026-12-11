import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { cleanup, render, screen } from '@testing-library/react';
import { RDFS } from '@faubulous/mentor-rdf';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createLiteralView, createProperty, createTestCardBody } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

/**
 * Render a collapsed card whose description has the given text, pinned or not.
 * @param description The text of the description.
 * @param pinned Whether the description is pinned, and shown under the title bar.
 * @returns What a click on the card opens.
 */
function renderCard(description: string, pinned = true) {
	const onToggle = vi.fn();
	const cardBody = createTestCardBody([createProperty('rdfs:comment', [createLiteralView(description)])]);
	const listItem = createResourceListItem('Tree', { subject: cardBody.subject, pins: pinned ? [{ predicate: RdfDataFactory.namedNode(RDFS.comment), scope: 'workspace' }] : [] });

	render(
		<div className="form-editor" style={{ height: 'auto', overflow: 'visible' }}>
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {}, labelPredicates: [], descriptionPredicates: [RdfDataFactory.namedNode(RDFS.comment)] }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 600 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody])} expanded={false} onToggle={onToggle} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	return { onToggle, values: () => document.querySelector<HTMLElement>('.pinned-property.is-description > .pinned-property-values')! };
}

describe('ResourceCard, its pinned description in a browser', () => {
	it('offers Show more under a description that is cut, which shows it whole and Show less cuts it again, without opening the card', async () => {
		const { onToggle, values } = renderCard(Array.from({ length: 80 }, (_, index) => `word${index}`).join(' '));

		await expect.poll(() => screen.queryByRole('button', { name: 'Show more' })).not.toBeNull();

		const cutHeight = values().getBoundingClientRect().height;

		expect(values().scrollHeight).toBeGreaterThan(values().clientHeight);

		await userEvent.click(screen.getByRole('button', { name: 'Show more' }));

		expect(values().getBoundingClientRect().height).toBeGreaterThan(cutHeight);
		expect(values().scrollHeight).toBeLessThanOrEqual(values().clientHeight);
		expect(screen.getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded')).toBe('true');

		await userEvent.click(screen.getByRole('button', { name: 'Show less' }));

		expect(values().getBoundingClientRect().height).toBe(cutHeight);
		expect(onToggle).not.toHaveBeenCalled();
	});

	it('draws the rule under the title bar only over the pinned properties, so a card without them ends on its own border', async () => {
		renderCard('A tree bearing apples');
		await expect.poll(() => document.querySelector('.pinned-properties-list')).not.toBeNull();

		expect(getComputedStyle(document.querySelector('.resource-card-title-bar')!).borderBottomWidth).toBe('1px');

		cleanup();
		renderCard('A tree bearing apples', false);

		expect(document.querySelector('.resource-card-title-bar')?.nextElementSibling).toBeNull();
		expect(getComputedStyle(document.querySelector('.resource-card-title-bar')!).borderBottomWidth).toBe('0px');
	});

	it('offers no Show more under a description that fits', async () => {
		const { values } = renderCard('A tree bearing apples');

		await expect.poll(() => values().textContent).toBe('A tree bearing apples');

		expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
	});
});
