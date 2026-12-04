import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from '@testing-library/react';
import { RDFS } from '@faubulous/mentor-rdf';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createLiteralView, createProperty, createTestCardBody } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { FormEditorContext } from '../state/form-editor-context';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { CompactResourceCard } from './compact-resource-card';
import { getResourceTooltipAttributes, ResourceTooltip } from './resource-tooltip';

/**
 * Render two resources of no card, one at the top of the view and one at its bottom, with the
 * tooltip of the form.
 */
function renderResources(): { top: HTMLElement; bottom: HTMLElement } {
	const { container } = render(
		<div className="form-editor">
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}>
				<span className="top" style={{ position: 'fixed', top: 40, left: 40 }} {...getResourceTooltipAttributes(RdfDataFactory.namedNode('http://example.org/top'))}>top</span>
				<span className="bottom" style={{ position: 'fixed', bottom: 0, left: 40 }} {...getResourceTooltipAttributes(RdfDataFactory.namedNode('http://example.org/bottom'))}>bottom</span>
				<ResourceTooltip documentDataService={createResourceDataServiceStub()} storeDataService={createResourceDataServiceStub()} />
			</FormEditorContext.Provider>
		</div>
	);

	return { top: container.querySelector<HTMLElement>('.top')!, bottom: container.querySelector<HTMLElement>('.bottom')! };
}

/**
 * Rest the pointer on an element until its tooltip shows.
 * @param element The element.
 * @returns The tooltip.
 */
async function hover(element: HTMLElement): Promise<HTMLElement> {
	await userEvent.hover(element);
	await expect.poll(() => document.querySelector('.resource-tooltip'), { timeout: 2000 }).not.toBeNull();

	return document.querySelector<HTMLElement>('.resource-tooltip')!;
}

/**
 * Expect two positions within a pixel of each other, as the tooltip is placed by its whole-pixel
 * size.
 * @param actual The position found.
 * @param expected The position expected.
 */
function expectNear(actual: number, expected: number): void {
	expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1);
}

describe('ResourceTooltip, in a browser', () => {
	it('stands under its element, by the gap the stylesheet gives, from its left edge', async () => {
		const { top } = renderResources();
		const tooltip = await hover(top);
		const gap = parseFloat(getComputedStyle(tooltip).getPropertyValue('--tooltip-gap'));

		expect(gap).toBeGreaterThan(0);
		expectNear(tooltip.getBoundingClientRect().top, top.getBoundingClientRect().bottom + gap);
		expectNear(tooltip.getBoundingClientRect().left, top.getBoundingClientRect().left);
	});

	it('stands above an element at the bottom of the view', async () => {
		const { bottom } = renderResources();
		const tooltip = await hover(bottom);
		const gap = parseFloat(getComputedStyle(tooltip).getPropertyValue('--tooltip-gap'));

		expectNear(tooltip.getBoundingClientRect().bottom, bottom.getBoundingClientRect().top - gap);
	});

	it('shows the compact card through a translucent, blurred surface, its bars clipped to its rounded border', async () => {
		const subject = RdfDataFactory.namedNode('http://example.org/card');
		const header = createResourceListItem('card', { subject, types: createTypePills('Property'), usageCount: 3 });

		render(
			<div className="form-editor">
				<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}>
					<CompactResourceCard cardHeader={header} dataService={createResourceDataServiceStub()} />
				</FormEditorContext.Provider>
			</div>
		);

		const card = document.querySelector<HTMLElement>('.resource-card.is-compact')!;
		const style = getComputedStyle(card);
		// The colour reads as `color(srgb r g b / a)` or `rgba(r, g, b, a)`; an opaque one has no alpha.
		const alpha = Number(style.backgroundColor.match(/\/\s*([\d.]+)\)$/)?.[1] ?? style.backgroundColor.match(/rgba\([^)]*,\s*([\d.]+)\)$/)?.[1] ?? 1);

		expect(style.overflow).toBe('hidden');
		expect(parseFloat(style.borderTopLeftRadius)).toBeGreaterThan(0);
		expect(style.backdropFilter).toContain('blur');
		expect(alpha).toBeLessThan(1);
		expect(card.querySelector('.compact-card-title-bar .value-pill')?.textContent).toBe('Property');
	});

	it('wraps a pinned description at the text line of the card, not at the line box of a row', async () => {
		const cardBody = createTestCardBody([createProperty('rdfs:comment', [createLiteralView(Array.from({ length: 40 }, (_, index) => `word${index}`).join(' '))])]);
		const header = createResourceListItem('card', { subject: cardBody.subject, pins: [{ predicate: RdfDataFactory.namedNode(RDFS.comment), scope: 'workspace' }] });

		render(
			<div className="form-editor">
				<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {}, labelPredicates: [], descriptionPredicates: [RdfDataFactory.namedNode(RDFS.comment)] }}>
					<CompactResourceCard cardHeader={header} dataService={createResourceDataServiceStub([cardBody])} />
				</FormEditorContext.Provider>
			</div>
		);

		await expect.poll(() => document.querySelector('.pinned-property.is-description > .pinned-property-values')).not.toBeNull();

		const style = getComputedStyle(document.querySelector('.pinned-property.is-description > .pinned-property-values')!);

		expect(parseFloat(style.lineHeight)).toBeCloseTo(1.3 * parseFloat(style.fontSize), 1);
	});
});
