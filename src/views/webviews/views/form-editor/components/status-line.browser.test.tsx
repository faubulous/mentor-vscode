import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, render, within } from '@testing-library/react';
import { RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { EXAMPLE_NAMESPACE, TEST_NAMESPACES, createIriView, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';
import { StatusLine } from './status-line';

const NAMESPACES = Object.entries(TEST_NAMESPACES).map(([prefix, iri]) => ({ prefix, iri }));

/**
 * Render an expanded card of a label and a resource value above the status line, in a view of a
 * given width that has no context bar, which the title bar of the card would stay under.
 * @param width The width of the view.
 * @returns The view.
 */
async function renderForm(width = 1200): Promise<HTMLElement> {
	const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')]), createProperty('rdfs:seeAlso', [createIriView('ex:Forest', 'Forest')])]));
	const listItem = createResourceListItem('Tree', { subject: cardBody.subject });

	render(
		<div className="form-editor" style={{ width, height: 400, '--form-context-bar-height': '0px' } as React.CSSProperties}>
			<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(createEditingHostStub()), namespaces: NAMESPACES, languageTags: {}, labelPredicates: [] }}>
				<div className="form-editor-body">
					<div className="form-editor-scroll">
						<div className="form-editor-content">
							<div className="form-block is-resource">
								<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody])} expanded onToggle={() => undefined} />
							</div>
						</div>
					</div>
				</div>
				<StatusLine />
			</FormEditorContext.Provider>
		</div>
	);

	await expect.poll(() => document.querySelectorAll('.statement-line:not(.is-types-row)').length).toBeGreaterThan(1);

	return document.querySelector<HTMLElement>('.form-editor')!;
}

/**
 * The row of a property.
 * @param label The label of the property.
 */
function rowOf(label: string): HTMLElement {
	return within(document.body).getByRole('group', { name: label });
}

/**
 * The details the status line shows: the prefixed name and the IRI.
 */
function details(): string[] {
	return Array.from(document.querySelectorAll('.status-line-details > span')).map(span => span.textContent ?? '');
}

/**
 * The words of the hints the status line shows whole.
 */
function shownHints(): string[] {
	return Array.from(document.querySelectorAll('.status-line-hint:not(.is-dropped) .status-line-word')).map(word => word.textContent ?? '');
}

/**
 * Put the focus into the predicate field of a row by a click on its label.
 * @param label The label of the property.
 */
async function focusPredicate(label: string): Promise<void> {
	await userEvent.click(rowOf(label).querySelector<HTMLElement>('.statement-predicate')!);
	await expect.poll(() => rowOf(label).querySelector('.statement-predicate')!.contains(document.activeElement)).toBe(true);
}

describe('The status line, in a browser', () => {
	it('stands at the bottom edge of the view, one line high, set off by a hairline', async () => {
		const view = await renderForm();
		const line = document.querySelector<HTMLElement>('.status-line')!;

		expect(Math.round(line.getBoundingClientRect().bottom)).toBe(Math.round(view.getBoundingClientRect().bottom));
		expect(line.getBoundingClientRect().height).toBe(22);
		expect(getComputedStyle(line).borderTopStyle).toBe('solid');
	});

	it('shows the prefixed name and the IRI of the predicate, the resource value and the card under the pointer', async () => {
		await renderForm();

		await userEvent.hover(rowOf('rdfs:label').querySelector<HTMLElement>('.statement-predicate')!);
		await expect.poll(details).toEqual(['rdfs:label', RDFS.label]);

		await userEvent.hover(rowOf('rdfs:seeAlso').querySelector<HTMLElement>('.value-text [data-iri]')!);
		await expect.poll(details).toEqual(['ex:Forest', `${EXAMPLE_NAMESPACE}Forest`]);

		await userEvent.hover(document.querySelector<HTMLElement>('.resource-card-title-bar')!);
		await expect.poll(details).toEqual(['ex:Tree', `${EXAMPLE_NAMESPACE}Tree`]);
	});

	it('shows the details of the element with the focus where the pointer is on nothing with an IRI, and none for a literal', async () => {
		await renderForm();
		await focusPredicate('rdfs:seeAlso');

		await userEvent.hover(within(rowOf('rdfs:label')).getByLabelText('Value 1'));
		await expect.poll(details).toEqual(['rdfs:seeAlso', RDFS.seeAlso]);

		await userEvent.click(within(rowOf('rdfs:label')).getByLabelText('Value 1'));
		await expect.poll(details).toEqual([]);
	});

	it('shows the keys that apply to the element with the focus, whatever the pointer is on', async () => {
		await renderForm();
		await focusPredicate('rdfs:seeAlso');

		await expect.poll(shownHints).toEqual(['Value', 'Menu', 'Row below', 'Move row']);
		expect(document.querySelector('.status-line-key')?.textContent).toBe('Ctrl+→');
		// The arrow is set in the font of the interface, which draws it, the rest of the key in monospace.
		expect(getComputedStyle(document.querySelector('.status-line-key .key-label-symbol')!).fontFamily).not.toBe(getComputedStyle(document.querySelector('.status-line-key')!).fontFamily);
		expect(document.querySelector('.status-line-key .key-label-symbol')?.textContent).toBe('→');

		await userEvent.hover(document.querySelector<HTMLElement>('.resource-card-title-bar')!);

		expect(shownHints()).toEqual(['Value', 'Menu', 'Row below', 'Move row']);

		await userEvent.click(within(rowOf('rdfs:label')).getByLabelText('Value 1'));
		await expect.poll(shownHints).toEqual(['Done', 'Back to card', 'New line', 'Property', 'Menu', 'Rename property']);

		await act(async () => document.querySelector<HTMLElement>('.resource-card-chevron')!.focus());
		await expect.poll(shownHints).toEqual(['Edit', 'Next block', 'Expand or Collapse', 'Menu', 'Insert below', 'Move card']);

		const cells = rowOf('rdfs:seeAlso').querySelector<HTMLElement>(':scope > .statement-cells')!;

		// The column of the language tags is no field of the row.
		await userEvent.click(cells, { button: 'right', position: { x: cells.clientWidth - 40, y: 10 } });
		await expect.poll(shownHints).toEqual(['Select', 'Run', 'Close']);
	});

	it('gives the hints the room the details leave, as many whole ones as fit, and cuts the IRI only where the details alone do not fit', async () => {
		const view = await renderForm();
		const line = document.querySelector<HTMLElement>('.status-line')!;
		const iri = (): HTMLElement => line.querySelector<HTMLElement>('.status-line-iri')!;

		await focusPredicate('rdfs:seeAlso');
		// The pointer rests on the status line, which stays where it is as the view narrows.
		await userEvent.hover(line);
		await expect.poll(details).toEqual(['rdfs:seeAlso', RDFS.seeAlso]);
		await expect.poll(shownHints).toHaveLength(4);

		const detailsWidth = line.querySelector('.status-line-details')!.getBoundingClientRect().width;
		const hintWidths = Array.from(line.querySelectorAll<HTMLElement>('.status-line-hint')).map(hint => hint.getBoundingClientRect().width);

		const padding = parseFloat(getComputedStyle(line).paddingLeft) + parseFloat(getComputedStyle(line).paddingRight);

		// Room for the details and the first two hints, not the third.
		view.style.width = `${detailsWidth + hintWidths[0] + hintWidths[1] + padding + 40}px`;

		await expect.poll(shownHints).toEqual(['Value', 'Menu']);
		expect(iri().scrollWidth).toBeLessThanOrEqual(iri().clientWidth);

		for (const hint of line.querySelectorAll<HTMLElement>('.status-line-hint:not(.is-dropped)')) {
			expect(hint.getBoundingClientRect().right).toBeLessThanOrEqual(line.getBoundingClientRect().right);
			expect(hint.getBoundingClientRect().left).toBeGreaterThan(line.querySelector('.status-line-details')!.getBoundingClientRect().right);
		}

		view.style.width = `${detailsWidth / 2}px`;

		await expect.poll(shownHints).toEqual([]);
		expect(iri().scrollWidth).toBeGreaterThan(iri().clientWidth);
		expect(line.querySelector('.status-line-name')!.textContent).toBe('rdfs:seeAlso');
	});
});
