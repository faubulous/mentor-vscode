import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, render, within } from '@testing-library/react';
import { useState } from 'react';
import { RDFS } from '@faubulous/mentor-rdf';
import { createEditingHostStub, EditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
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
 * A card that can be written, collapsed at first, expanding and collapsing by its chevron, on a page
 * without the context bar its title bar would stay under.
 * @param props Whether the resource can be renamed, which shows its IRI as a field, whether the
 * definition tree revealed it, and the host the edits go to.
 * @returns The card.
 */
function Card({ renamable = false, revealed = false, host }: { renamable?: boolean; revealed?: boolean; host?: EditingHostStub }): React.JSX.Element {
	const [expanded, setExpanded] = useState(false);
	const onRenameResource = renamable ? () => { } : undefined;
	const cardHeader = createResourceListItem('Tree', { subject: CARD_BODY.subject, localPart: renamable ? 'Tree' : undefined });

	return (
		<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(host ?? createEditingHostStub()), namespaces: [], languageTags: {}, labelPredicates: [RdfDataFactory.namedNode(RDFS.label)], onRenameResource, revealedResource: revealed ? CARD_BODY.subject : undefined }}>
			<div className="form-editor-content" style={{ '--form-context-bar-height': '0px' } as React.CSSProperties}>
				<div className="form-block is-resource" style={{ width: 600 }}>
					<ResourceCard cardHeader={cardHeader} dataService={createResourceDataServiceStub([CARD_BODY])} expanded={expanded} onToggle={() => setExpanded(current => !current)} />
				</div>
			</div>
		</FormEditorContext.Provider>
	);
}

describe('ResourceCard, its focus in a browser', () => {
	it('goes into the card by Enter on its expander, expanding it and putting the focus into its label, and keeps it expanded by Enter there again', async () => {
		render(<div className="form-editor" style={THEME}><Card /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;
		const chevron = card.querySelector<HTMLElement>('.resource-card-chevron')!;

		chevron.focus();
		await userEvent.keyboard('{Enter}');

		await vi.waitFor(() => expect(document.activeElement).toBe(within(card).getByLabelText('Value 1')));
		expect(card.classList.contains('is-expanded')).toBe(true);

		card.querySelector<HTMLElement>('.resource-card-chevron')!.focus();
		await userEvent.keyboard('{Enter}');

		await vi.waitFor(() => expect(document.activeElement).toBe(within(card).getByLabelText('Value 1')));
		expect(card.classList.contains('is-expanded')).toBe(true);
	});

	it('leaves a field for the expander of the card by Escape, keeping the text typed, which is written as the field is left', async () => {
		const host = createEditingHostStub();

		render(<div className="form-editor" style={THEME}><Card host={host} /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;

		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-chevron')!);

		const field = within(card).getByLabelText('Value 1');

		await userEvent.click(field);
		await userEvent.keyboard('{Control>}a{/Control}Oak{Escape}');

		expect(document.activeElement).toBe(card.querySelector('.resource-card-chevron'));
		await vi.waitFor(() => expect(JSON.stringify(host.submitted)).toContain('"Oak"'));
	});

	it('shows the IRI of an expanded card muted, and draws no rail beside its rows', async () => {
		render(<div className="form-editor" style={{ ...THEME, '--vscode-descriptionForeground': 'rgb(150, 150, 150)' } as React.CSSProperties}><Card /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;

		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);

		const guide = getComputedStyle(card.querySelector('.resource-card-body > .statement-list')!, '::before');

		expect(getComputedStyle(card.querySelector('.resource-card-iri')!).color).toBe('rgb(150, 150, 150)');
		expect(guide.content).toBe('none');
	});

	it('frames the card in grey and names it, expanded, by its IRI in the size of a title after the icon of the type, where the text of the rows starts, centred in the title bar', async () => {
		render(<div className="form-editor" style={THEME}><Card /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;

		await userEvent.click(card.querySelector<HTMLElement>('.resource-card-title-bar .type-icon')!);

		const titleBar = card.querySelector<HTMLElement>(':scope > .resource-card-title-bar')!;
		const text = titleBar.querySelector<HTMLElement>('.type-icon + .resource-card-iri .resource-card-iri-text')!;

		expect(getComputedStyle(card).borderTopColor).toBe('rgb(37, 37, 37)');
		expect(getComputedStyle(card).borderLeftWidth).toBe('1px');
		expect(card.querySelector('.resource-card-footer')).toBeNull();
		expect(getComputedStyle(text).fontSize).toBe(getComputedStyle(text).getPropertyValue('--title-size').trim());
		expect(Math.round(text.getBoundingClientRect().left)).toBe(Math.round(card.querySelector<HTMLElement>('.statement-line .statement-cells')!.getBoundingClientRect().left));

		// The room above the text of the IRI is the room under it.
		const barBox = titleBar.getBoundingClientRect();
		const textBox = text.getBoundingClientRect();

		expect(Math.abs((textBox.top - barBox.top) - (barBox.bottom - textBox.bottom))).toBeLessThanOrEqual(1);
	});

	it('makes the title bar of a collapsed card the whole card, and that of an expanded card as high, the last row ending a little before the edge of the card', async () => {
		render(<div className="form-editor" style={THEME}><Card /></div>);

		const card = document.querySelector<HTMLElement>('.resource-card')!;
		const titleBar = card.querySelector<HTMLElement>(':scope > .resource-card-title-bar')!;

		expect(titleBar.getBoundingClientRect().height).toBe(32);
		expect(card.clientHeight).toBe(32);

		await userEvent.click(titleBar.querySelector<HTMLElement>('.type-icon')!);

		const body = card.querySelector<HTMLElement>(':scope > .resource-card-body')!;
		const lastRow = body.querySelector<HTMLElement>('.add-property-row')!;

		expect(titleBar.getBoundingClientRect().height).toBe(32);
		expect(body.getBoundingClientRect().bottom - lastRow.getBoundingClientRect().bottom).toBe(4);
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
