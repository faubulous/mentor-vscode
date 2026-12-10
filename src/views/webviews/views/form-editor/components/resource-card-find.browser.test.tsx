import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { EXAMPLE_NAMESPACE, createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const CARD_BODY = withAnchors({ ...createTestCardBody([createProperty('rdfs:comment', [createLiteralView('An agreement having a balance, as in a bank account, or a Bank card.')])]), subject: RdfDataFactory.namedNode(`${EXAMPLE_NAMESPACE}BankAccount`) });

/**
 * Render the expanded card of the resource with the find of the form set to a text.
 * @param readOnly Whether the document cannot be written, so the card shows text instead of fields.
 */
function renderCard(readOnly: boolean): void {
	render(
		<div className="form-editor">
			<FormEditorContext.Provider value={{ readOnly, editing: readOnly ? undefined : new EditingController(createEditingHostStub()), namespaces: [], languageTags: {}, filterText: 'bank' }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 600 }}>
						<ResourceCard cardHeader={createResourceListItem('Tree', { subject: CARD_BODY.subject, prefixedName: undefined })} dataService={createResourceDataServiceStub([CARD_BODY])} expanded onToggle={() => undefined} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);
}

/**
 * The marks of the matches of the find in the card.
 */
function marks(): HTMLElement[] {
	return Array.from(document.querySelectorAll<HTMLElement>('.resource-card-body mark.filter-match'));
}

describe('ResourceCard, the matches of the find in a browser', () => {
	it('marks the matches in the text of a literal field behind its text, where the text area draws it', async () => {
		renderCard(false);

		await expect.poll(() => marks().length).toBe(2);

		const field = document.querySelector<HTMLTextAreaElement>('.literal-field-input')!;
		const [first] = marks();

		expect(marks().map(mark => mark.textContent)).toEqual(['bank', 'Bank']);
		expect(first.closest('.auto-size-copy')).not.toBeNull();
		expect(getComputedStyle(first).visibility).toBe('visible');
		expect(getComputedStyle(first).color).toBe('rgba(0, 0, 0, 0)');
		// The text area lies over the copy, whose marks stand inside it.
		expect(first.getBoundingClientRect().top).toBeGreaterThanOrEqual(field.getBoundingClientRect().top);
		expect(first.getBoundingClientRect().bottom).toBeLessThanOrEqual(field.getBoundingClientRect().bottom);
	});

	it('marks the matches in the text of a literal and of the IRI where the card only reads', async () => {
		renderCard(true);

		await expect.poll(() => marks().length).toBe(2);

		expect(getComputedStyle(marks()[0]).visibility).toBe('visible');
		expect(Array.from(document.querySelectorAll('.resource-card-iri-text mark.filter-match')).map(mark => mark.textContent)).toEqual(['Bank']);
	});
});
