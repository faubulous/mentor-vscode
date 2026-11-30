// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWebview } from '@src/utilities/mocks/webview-test-utils';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { EXAMPLE_NAMESPACE } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ResourceListItemData } from '../form-editor-model';
import { FormEditorContext, FormEditorContextValue } from '../state/form-editor-context';
import { ResourceCardFooter } from './resource-card-footer';

const TREE = createResourceListItem('Tree', { localPart: 'Tree', usageCount: 2, position: { line: 3, character: 0 } });

/**
 * Render the footer of an expanded card, with the callbacks of the form recorded.
 * @param listItem The resource.
 * @param context What the form provides besides.
 */
function renderFooter(listItem: ResourceListItemData = TREE, context: Partial<FormEditorContextValue> = {}) {
	const onRenameResource = vi.fn();

	const { container } = renderWebview(
		<FormEditorContext.Provider value={{ readOnly: false, namespaces: [], languageTags: {}, onRenameResource, ...context }}>
			<ResourceCardFooter cardHeader={listItem} />
		</FormEditorContext.Provider>
	);

	return { container, onRenameResource, field: screen.queryByLabelText('IRI') as HTMLInputElement | null };
}

/**
 * Type into the field, as the user does.
 */
function type(field: HTMLElement, text: string): void {
	(field as HTMLInputElement).value = text;
	fireEvent.input(field);
}

describe('ResourceCardFooter', () => {
	it('shows the full IRI in one field, and renames the resource to the IRI typed when Enter is pressed', () => {
		const { field, onRenameResource } = renderFooter();

		expect(field?.value).toBe(TREE.subject.value);

		type(field!, `${EXAMPLE_NAMESPACE}Oak`);
		fireEvent.keyDown(field!, { key: 'Enter' });

		expect(onRenameResource).toHaveBeenCalledWith(TREE.subject, `${EXAMPLE_NAMESPACE}Oak`);
	});

	it('renames when the field is left, and not to the same IRI', () => {
		const { field, onRenameResource } = renderFooter();

		fireEvent.blur(field!);
		type(field!, `${EXAMPLE_NAMESPACE}Oak`);
		fireEvent.blur(field!);

		expect(onRenameResource.mock.calls).toEqual([[TREE.subject, `${EXAMPLE_NAMESPACE}Oak`]]);
	});

	it('marks an IRI of another namespace or with a local part that cannot be written as it is, renames nothing to it, and gives the text up on Escape', () => {
		const { field, onRenameResource } = renderFooter();

		type(field!, 'http://other.org/ns#Tree');
		fireEvent.keyDown(field!, { key: 'Enter' });

		expect(field?.hasAttribute('invalid')).toBe(true);
		expect(field?.getAttribute('title')).toMatch(/namespace/);

		type(field!, `${EXAMPLE_NAMESPACE}an oak`);
		fireEvent.keyDown(field!, { key: 'Enter' });

		expect(field?.hasAttribute('invalid')).toBe(true);
		expect(onRenameResource).not.toHaveBeenCalled();

		fireEvent.keyDown(field!, { key: 'Escape' });

		expect(field?.value).toBe(TREE.subject.value);
		expect(field?.hasAttribute('invalid')).toBe(false);
	});
	it('shows the IRI as text where the document cannot be written', () => {
		const { field } = renderFooter(TREE, { readOnly: true });

		expect(field).toBeNull();
		expect(screen.getByText(TREE.subject.value).classList.contains('resource-card-iri-text')).toBe(true);
		expect(screen.queryByRole('button', { name: TREE.subject.value })).toBeNull();
	});

	it('shows the identifier of a blank node, which has no IRI to rename', () => {
		renderFooter({ ...TREE, subject: RdfDataFactory.blankNode('b1'), prefixedName: undefined, localPart: undefined });

		expect(screen.getByText('_:b1').classList.contains('resource-card-iri-text')).toBe(true);
		expect(screen.queryByRole('button', { name: '_:b1' })).toBeNull();
	});
});
