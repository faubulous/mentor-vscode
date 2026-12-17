import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { computedColorOf } from '@src/utilities/mocks/webview-test-utils';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

/**
 * The colours of a VS Code theme the edge of a card reads, with the class VS Code gives the body.
 */
interface ThemeColors {
	/**
	 * The classes of the body in the theme.
	 */
	bodyClass: string;
	/**
	 * The background of the editor.
	 */
	background: string;
	/**
	 * The foreground.
	 */
	foreground: string;
	/**
	 * The contrast border, which only high-contrast themes set.
	 */
	contrastBorder?: string;
}

/**
 * The default light and high-contrast themes of VS Code.
 */
const THEMES: Record<string, ThemeColors> = {
	'Light Modern': { bodyClass: 'vscode-light', background: '#ffffff', foreground: '#3b3b3b' },
	'Dark High Contrast': { bodyClass: 'vscode-high-contrast', background: '#000000', foreground: '#ffffff', contrastBorder: '#6fc3df' },
	'Light High Contrast': { bodyClass: 'vscode-high-contrast vscode-high-contrast-light', background: '#ffffff', foreground: '#292929', contrastBorder: '#0f4a85' }
};

/**
 * Apply the colours of a theme to the page.
 * @param theme The colours of the theme.
 */
function applyTheme(theme: ThemeColors): void {
	document.body.className = theme.bodyClass;
	document.documentElement.style.setProperty('--vscode-editor-background', theme.background);
	document.documentElement.style.setProperty('--vscode-foreground', theme.foreground);

	if (theme.contrastBorder) {
		document.documentElement.style.setProperty('--vscode-contrastBorder', theme.contrastBorder);
	}
}

/**
 * Render a collapsed card of the list.
 * @returns The card.
 */
function renderListCard(): HTMLElement {
	const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')])]));
	const listItem = createResourceListItem('Tree', { subject: cardBody.subject });

	render(
		<div className="form-editor">
			<FormEditorContext.Provider value={{ readOnly: true, namespaces: [], languageTags: {} }}>
				<div className="form-editor-content">
					<div className="form-block is-resource" style={{ width: 600 }}>
						<ResourceCard cardHeader={listItem} dataService={createResourceDataServiceStub([cardBody])} expanded={false} onToggle={() => undefined} />
					</div>
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	return document.querySelector<HTMLElement>('.form-block > .resource-card')!;
}

/**
 * The relative luminance of a colour as the computed style gives it.
 * @param color The colour, as `rgb(…)` or `color(srgb …)`.
 * @returns The luminance.
 */
function luminanceOf(color: string): number {
	const scale = color.startsWith('color(') ? 1 : 255;
	const channels = color.replace(/^color\(srgb/, '').match(/[\d.]+/g)!.slice(0, 3).map(Number);
	const [red, green, blue] = channels.map(channel => {
		const value = channel / scale;

		return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});

	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * The contrast ratio between two colours.
 * @param first The first colour.
 * @param second The second colour.
 * @returns The ratio, at least 1.
 */
function contrastOf(first: string, second: string): number {
	const [lighter, darker] = [luminanceOf(first), luminanceOf(second)].sort((a, b) => b - a);

	return (lighter + 0.05) / (darker + 0.05);
}

afterEach(() => {
	cleanup();
	document.body.className = '';
	document.documentElement.removeAttribute('style');
});

describe('ResourceCard, in the themes of VS Code', () => {
	it('draws the edge of a card of the list a faint step from the editor in a light theme, as in a dark one', () => {
		const theme = THEMES['Light Modern'];

		applyTheme(theme);

		const edge = getComputedStyle(renderListCard()).borderTopColor;

		expect(contrastOf(edge, computedColorOf(theme.background))).toBeLessThan(1.2);
	});

	it.each(['Dark High Contrast', 'Light High Contrast'])('draws the edge of a card of the list in the contrast border in %s', name => {
		const theme = THEMES[name];

		applyTheme(theme);

		const edge = getComputedStyle(renderListCard()).borderTopColor;

		expect(edge).toBe(computedColorOf(theme.contrastBorder!));
	});
});
