import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { cleanup, render } from '@testing-library/react';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

/**
 * The colours of a theme of VS Code the fill under the pointer is taken from.
 */
const THEME = { '--vscode-foreground': 'rgb(204, 204, 204)', '--vscode-editor-background': 'rgb(31, 31, 31)', '--vscode-list-hoverBackground': 'rgb(42, 45, 46)' } as React.CSSProperties;

/**
 * Render a collapsed card of a resource with the given description, or none, below the room the
 * context bar takes, under which its title bar stays.
 * @param description The text of the description, if the resource has one.
 * @param onToggle Toggles the card.
 */
function renderCard(description: string | undefined, onToggle: () => void = () => undefined): void {
	const listItem = createResourceListItem('Tree', { description });

	render(
		<div className="form-editor" style={{ ...THEME, height: 'auto', overflow: 'visible' }}>
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 600, marginTop: 40 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub()} expanded={false} onToggle={onToggle} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);
}

describe('ResourceCard, its description in a browser', () => {
	it('shows the description under the label, aligned with it, with no rule under the title bar, and nothing for a card without one', () => {
		renderCard('A tree bearing apples');

		const definition = document.querySelector<HTMLElement>('.resource-card-title-bar + .resource-card-definition')!;
		const label = document.querySelector<HTMLElement>('.resource-card-label')!;

		expect(definition.textContent).toBe('A tree bearing apples');
		expect(getComputedStyle(document.querySelector('.resource-card-title-bar')!).borderBottomWidth).toBe('0px');
		expect(Math.round(definition.getBoundingClientRect().left + parseFloat(getComputedStyle(definition).paddingLeft))).toBe(Math.round(label.getBoundingClientRect().left));

		cleanup();
		renderCard(undefined);

		expect(document.querySelector('.resource-card-title-bar')?.nextElementSibling).toBeNull();
	});

	it('shades the whole item under the pointer as one box, clear of the lines above and under it, and expands on a click on the description', async () => {
		const onToggle = vi.fn();

		renderCard('A tree bearing apples', onToggle);

		const card = document.querySelector<HTMLElement>('.form-block > .resource-card')!;
		const definition = card.querySelector<HTMLElement>('.resource-card-definition')!;

		await userEvent.hover(definition);

		const box = getComputedStyle(card, '::before');

		expect(box.backgroundColor).toBe('rgb(42, 45, 46)');
		expect([box.top, box.bottom, box.left, box.right]).toEqual(['3px', '3px', '0px', '0px']);
		expect(getComputedStyle(card.querySelector('.resource-card-title-bar')!).backgroundColor).toBe('rgba(0, 0, 0, 0)');
		expect(getComputedStyle(definition).cursor).toBe('pointer');

		await userEvent.click(definition);

		expect(onToggle).toHaveBeenCalledOnce();
		expect(document.activeElement).toBe(card.querySelector('.resource-card-chevron'));
	});
});
