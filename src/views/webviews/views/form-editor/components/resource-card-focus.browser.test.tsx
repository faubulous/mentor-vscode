import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render, within } from '@testing-library/react';
import { useState } from 'react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const CARD_BODY = withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')])]));

/**
 * A card that can be written, collapsed at first, expanding and collapsing by its chevron.
 * @returns The card.
 */
function Card(): React.JSX.Element {
	const [expanded, setExpanded] = useState(false);

	return (
		<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(createEditingHostStub()), namespaces: [], languageTags: {} }}>
			<div className="form-block is-resource" style={{ width: 600 }}>
				<ResourceCard cardHeader={createResourceListItem('Tree', { subject: CARD_BODY.subject })} dataService={createResourceDataServiceStub([CARD_BODY])} expanded={expanded} onToggle={() => setExpanded(current => !current)} />
			</div>
		</FormEditorContext.Provider>
	);
}

describe('ResourceCard, its focus in a browser', () => {
	it('marks the card while its chevron has the focus, which a click on the title bar gives it, and not while a field of the card has the focus', async () => {
		render(<div className="form-editor"><Card /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;
		const chevron = card.querySelector<HTMLElement>('.resource-card-chevron')!;
		const restingBorder = getComputedStyle(card).borderTopColor;

		// A click on the title bar of the collapsed card expands it, and gives the chevron the focus.
		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .resource-card-types')!);

		expect(card.classList.contains('is-expanded')).toBe(true);
		expect(document.activeElement).toBe(chevron);
		expect(getComputedStyle(card).borderTopColor).not.toBe(restingBorder);

		await expect.poll(() => within(card).queryByLabelText('Value 1')).not.toBeNull();
		await userEvent.click(within(card).getByLabelText('Value 1'));

		expect(getComputedStyle(card).borderTopColor).toBe(restingBorder);

		// A click on the title bar of the expanded card gives the chevron the focus again.
		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar')!, { position: { x: 200, y: 10 } });

		expect(document.activeElement).toBe(chevron);
		expect(card.classList.contains('is-expanded')).toBe(true);
	});
});
