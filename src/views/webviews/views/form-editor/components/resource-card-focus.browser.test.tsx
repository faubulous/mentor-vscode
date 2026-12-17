import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, render, within } from '@testing-library/react';
import { useState } from 'react';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { computedColorOf } from '@src/utilities/mocks/webview-test-utils';
import { runFormEditorCommand } from '../hooks/use-form-editor-command';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

const CARD_BODY = withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')])]));

/**
 * The foreground of the theme the colours of the card are mixed from.
 */
const FOREGROUND = 'rgb(204, 204, 204)';

/**
 * The background of the editor in the theme the colours of the card are mixed from.
 */
const EDITOR_BACKGROUND = 'rgb(31, 31, 31)';

/**
 * The colours of a theme of VS Code the edge of a card, the bar of a row and the fill of a row are
 * mixed from.
 */
const THEME = { '--vscode-foreground': FOREGROUND, '--vscode-editor-background': EDITOR_BACKGROUND, '--vscode-list-hoverBackground': 'rgb(42, 45, 46)' } as React.CSSProperties;

/**
 * A card that can be written, collapsed at first, expanding and collapsing by its chevron, on a page
 * without the context bar its title bar would stay under.
 * @param props Whether the resource can be renamed, which shows its IRI as a field, whether the
 * definition tree revealed it, and what opens an IRI outside the editor.
 * @returns The card.
 */
function Card({ renamable = false, revealed = false, onOpenExternal }: { renamable?: boolean; revealed?: boolean; onOpenExternal?: (iri: string) => void }): React.JSX.Element {
	const [expanded, setExpanded] = useState(false);
	const onRenameResource = renamable ? () => { } : undefined;
	const cardHeader = createResourceListItem('Tree', { subject: CARD_BODY.subject, localPart: renamable ? 'Tree' : undefined });

	return (
		<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(createEditingHostStub()), namespaces: [], languageTags: {}, onRenameResource, onOpenExternal, revealedResource: revealed ? CARD_BODY.subject : undefined }}>
			<div className="form-editor-content" style={{ '--form-context-bar-height': '0px' } as React.CSSProperties}>
				<div className="form-block is-resource" style={{ width: 600 }}>
					<ResourceCard cardHeader={cardHeader} dataService={createResourceDataServiceStub([CARD_BODY])} expanded={expanded} onToggle={() => setExpanded(current => !current)} />
				</div>
			</div>
		</FormEditorContext.Provider>
	);
}

describe('ResourceCard, its focus in a browser', () => {
	it('shows the IRI of an expanded card muted, and draws no rail beside its rows', async () => {
		render(<div className="form-editor" style={{ ...THEME, '--vscode-descriptionForeground': 'rgb(150, 150, 150)' } as React.CSSProperties}><Card /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;

		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);

		const guide = getComputedStyle(card.querySelector('.resource-card-body > .statement-list')!, '::before');

		expect(getComputedStyle(card.querySelector('.resource-card-iri')!).color).toBe('rgb(150, 150, 150)');
		expect(guide.content).toBe('none');
	});

	it('frames the card and its footer in the edge of the theme, the footer one line of the IRI high, after a button in the column of the icon that opens the IRI', async () => {
		const onOpenExternal = vi.fn();

		render(<div className="form-editor" style={THEME}><Card onOpenExternal={onOpenExternal} /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;

		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);

		const footer = card.querySelector<HTMLElement>(':scope > .resource-card-footer')!;
		const button = within(footer).getByRole('button', { name: 'Open in Browser' });
		const icon = card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!;
		const text = footer.querySelector<HTMLElement>('.resource-card-iri-text')!;

		// The edge is a faint step from the editor towards the text, mixed from the colours of the theme.
		const edge = computedColorOf(`color-mix(in srgb, ${FOREGROUND} 4%, ${EDITOR_BACKGROUND})`);

		expect(getComputedStyle(card).borderTopColor).toBe(edge);
		expect(getComputedStyle(card).borderLeftWidth).toBe('1px');
		expect(getComputedStyle(footer).borderTopColor).toBe(edge);
		expect(Math.round(button.getBoundingClientRect().left)).toBe(Math.round(icon.getBoundingClientRect().left));
		expect(Math.round(text.getBoundingClientRect().left)).toBe(Math.round(card.querySelector<HTMLElement>('.statement-line .statement-cells')!.getBoundingClientRect().left));

		// The room above the text of the IRI is the room under it.
		const footerBox = footer.getBoundingClientRect();
		const textBox = text.getBoundingClientRect();

		expect(Math.round((textBox.top - footerBox.top - 1) - (footerBox.bottom - textBox.bottom))).toBe(0);

		await userEvent.click(button);

		expect(onOpenExternal).toHaveBeenCalledWith(CARD_BODY.subject.value);
	});

	it('makes the title bar of a collapsed card the whole card, and that of an expanded card as high as its footer, which follows the last row after a little room', async () => {
		render(<div className="form-editor" style={THEME}><Card onOpenExternal={() => undefined} /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;
		const titleBar = card.querySelector<HTMLElement>(':scope > .resource-card-title-bar')!;

		expect(titleBar.getBoundingClientRect().height).toBe(32);
		expect(card.clientHeight).toBe(32);

		await userEvent.click(titleBar.querySelector<HTMLElement>('.type-icon')!);

		const footer = card.querySelector<HTMLElement>(':scope > .resource-card-footer')!;
		const lastRow = card.querySelector<HTMLElement>(':scope > .resource-card-body .add-property-row')!;
		const icon = titleBar.querySelector<HTMLElement>('.type-icon')!.getBoundingClientRect();
		const linkIcon = footer.querySelector<HTMLElement>('vscode-icon')!.getBoundingClientRect();

		expect(titleBar.getBoundingClientRect().height).toBe(32);
		expect(footer.clientHeight).toBe(32);
		expect(footer.getBoundingClientRect().top - lastRow.getBoundingClientRect().bottom).toBe(4);
		// The icon of the footer is smaller than the icon of the type, on the same axis.
		expect(linkIcon.width).toBe(12);
		expect(linkIcon.left + linkIcon.width / 2).toBeCloseTo(icon.left + icon.width / 2, 0);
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

	it('makes the field of the IRI in the footer as wide as its prefixed name, which it shows whole and in the font of the interface', async () => {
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

		// A click on the title bar of the expanded card, past the row of its types, collapses it, and gives the chevron the focus again.
		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);

		expect(document.activeElement).toBe(chevron);
		expect(card.classList.contains('is-expanded')).toBe(false);
	});

	it('marks no row that holds the focus, and gives a row whose menu is open a fill', async () => {
		render(<div className="form-editor" style={THEME}><Card /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;

		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);
		await expect.poll(() => within(card).queryByLabelText('Value 1')).not.toBeNull();

		const field = within(card).getByLabelText('Value 1');
		const row = field.closest<HTMLElement>('.statement-line')!;

		await userEvent.click(field);

		expect(getComputedStyle(row).boxShadow).toBe('none');
		expect(getComputedStyle(row).backgroundColor).toBe('rgba(0, 0, 0, 0)');

		// The key on the row opens its menu; in the field it would open the menu of the value.
		act(() => {
			runFormEditorCommand('openMenu', row);
		});

		await expect.poll(() => row.querySelector(':scope > .row-gutter > .form-menu')).not.toBeNull();

		expect(getComputedStyle(row).boxShadow).toBe('none');
		expect(getComputedStyle(row).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
	});
});
