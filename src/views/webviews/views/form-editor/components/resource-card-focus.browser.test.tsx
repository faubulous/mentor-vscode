import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, render, within } from '@testing-library/react';
import { useState } from 'react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { runFormEditorCommand } from '../hooks/use-form-editor-command';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const CARD_BODY = withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')])]));

/**
 * The colours of a theme of VS Code the bar of a row and the fill of a row are mixed from.
 */
const THEME = { '--vscode-foreground': 'rgb(204, 204, 204)', '--vscode-editor-background': 'rgb(31, 31, 31)', '--vscode-list-hoverBackground': 'rgb(42, 45, 46)' } as React.CSSProperties;

/**
 * A card that can be written, collapsed at first, expanding and collapsing by its chevron.
 * @param props Whether the resource can be renamed, which shows its IRI as a field, and whether the
 * definition tree revealed it.
 * @returns The card.
 */
function Card({ renamable = false, revealed = false }: { renamable?: boolean; revealed?: boolean }): React.JSX.Element {
	const [expanded, setExpanded] = useState(false);
	const onRenameResource = renamable ? () => { } : undefined;
	const cardHeader = createResourceListItem('Tree', { subject: CARD_BODY.subject, localPart: renamable ? 'Tree' : undefined });

	return (
		<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(createEditingHostStub()), namespaces: [], languageTags: {}, onRenameResource, revealedResource: revealed ? CARD_BODY.subject : undefined }}>
			<div className="form-editor-content">
				<div className="form-block is-resource" style={{ width: 600 }}>
					<ResourceCard cardHeader={cardHeader} dataService={createResourceDataServiceStub([CARD_BODY])} expanded={expanded} onToggle={() => setExpanded(current => !current)} />
				</div>
			</div>
		</FormEditorContext.Provider>
	);
}

describe('ResourceCard, its focus in a browser', () => {
	it('shows the IRI of an expanded card in the blue of the resources, and draws no rail beside its rows', async () => {
		render(<div className="form-editor" style={{ ...THEME, '--vscode-textLink-foreground': 'rgb(55, 148, 255)' } as React.CSSProperties}><Card /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;

		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);

		const guide = getComputedStyle(card.querySelector('.resource-card-body > .statement-list')!, '::before');

		expect(getComputedStyle(card.querySelector('.resource-card-iri')!).color).toBe('rgb(55, 148, 255)');
		expect(guide.content).toBe('none');
	});

	it('frames a card the definition tree revealed over its sticky title bar, which would cover a frame of the card itself', async () => {
		render(<div className="form-editor" style={THEME}><Card revealed /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;

		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);

		const frame = getComputedStyle(card, '::after');
		const titleBar = getComputedStyle(card.querySelector('.resource-card-title-bar')!);

		expect(card.classList.contains('is-revealed')).toBe(true);
		expect(getComputedStyle(card).outlineStyle).toBe('none');
		expect(frame.borderTopStyle).toBe('solid');
		expect(frame.position).toBe('absolute');
		expect(parseInt(frame.zIndex)).toBeGreaterThan(parseInt(titleBar.zIndex));
	});

	it('makes the field of the IRI in the title bar as wide as its prefixed name, which it shows whole and in the font of the interface', async () => {
		render(<div className="form-editor" style={THEME}><Card renamable /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;

		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);

		const iri = card.querySelector<HTMLElement>('.resource-card-iri')!;
		const field = card.querySelector('.resource-card-iri-field') as HTMLElement & { updateComplete: Promise<boolean>, wrappedElement: HTMLInputElement };

		await field.updateComplete;

		const input = field.wrappedElement;
		const style = getComputedStyle(input);
		const context = document.createElement('canvas').getContext('2d')!;

		context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;

		const textWidth = context.measureText(input.value).width;

		expect(input.value).toBe('ex:Tree');
		expect(style.fontFamily).not.toMatch(/mono/i);
		expect(input.scrollWidth).toBeLessThanOrEqual(input.clientWidth);
		expect(iri.getBoundingClientRect().width).toBeLessThan(textWidth + 24);
	});

	it('toggles the card by a click on its title bar, which gives the chevron the focus, outlined only while the keyboard is in use', async () => {
		render(<div className="form-editor"><Card /></div>);

		const form = document.querySelector<HTMLElement>('.form-editor')!;
		const card = document.querySelector<HTMLElement>('.resource-card')!;
		const chevron = card.querySelector<HTMLElement>('.resource-card-chevron')!;
		const titleBar = card.querySelector<HTMLElement>('.resource-card-title-bar')!;

		// A click on the title bar of the collapsed card expands it, and gives the chevron the focus.
		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);

		expect(card.classList.contains('is-expanded')).toBe(true);
		expect(document.activeElement).toBe(chevron);
		expect(getComputedStyle(titleBar).outlineStyle).toBe('none');
		expect(getComputedStyle(chevron).outlineStyle).toBe('none');

		// The keyboard mode outlines the title bar of the open card, not its chevron.
		form.setAttribute('data-keyboard', '');

		expect(getComputedStyle(titleBar).outlineStyle).toBe('solid');
		expect(getComputedStyle(chevron).outlineStyle).toBe('none');

		await expect.poll(() => within(card).queryByLabelText('Value 1')).not.toBeNull();
		await userEvent.click(within(card).getByLabelText('Value 1'));

		// The outline goes with the focus.
		expect(getComputedStyle(titleBar).outlineStyle).toBe('none');
		form.removeAttribute('data-keyboard');

		// A click on the title bar of the expanded card collapses it, and gives the chevron the focus again.
		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar')!, { position: { x: 200, y: 10 } });

		expect(document.activeElement).toBe(chevron);
		expect(card.classList.contains('is-expanded')).toBe(false);
	});

	it('marks the row that holds the focus by a bar on its left, and keeps the bar with a fill on a row whose menu is open', async () => {
		render(<div className="form-editor" style={THEME}><Card /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;

		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);
		await expect.poll(() => within(card).queryByLabelText('Value 1')).not.toBeNull();

		const field = within(card).getByLabelText('Value 1');
		const row = field.closest<HTMLElement>('.statement-line')!;
		const typesRow = card.querySelector<HTMLElement>('.statement-line.is-types-row')!;

		expect(getComputedStyle(row).boxShadow).toBe('none');

		await userEvent.click(field);

		expect(getComputedStyle(row).boxShadow).toContain('inset');
		expect(getComputedStyle(typesRow).boxShadow).toBe('none');
		expect(getComputedStyle(row).backgroundColor).toBe('rgba(0, 0, 0, 0)');

		// The key on the row opens its menu; in the field it would open the menu of the value.
		act(() => {
			runFormEditorCommand('openMenu', row);
		});

		await expect.poll(() => row.querySelector(':scope > .row-gutter > .form-menu')).not.toBeNull();

		expect(getComputedStyle(row).boxShadow).toContain('inset');
		expect(getComputedStyle(row).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
	});
});
