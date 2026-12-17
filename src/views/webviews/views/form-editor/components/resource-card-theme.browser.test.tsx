import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createLiteralView, createProperty, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { computedColorOf } from '@src/utilities/mocks/webview-test-utils';
import { FormEditorContext } from '../state/form-editor-context';
import { ResourceCard } from './resource-card';

/**
 * The colours of a VS Code theme the edge of a card reads, with the classes VS Code gives the body.
 */
interface ThemeColors {
	/**
	 * The classes of the body in the theme.
	 */
	bodyClassName: string;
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
 * The colours of a high-contrast theme, which always sets a contrast border.
 */
interface HighContrastColors extends ThemeColors {
	/**
	 * The contrast border.
	 */
	contrastBorder: string;
}

/**
 * The default dark theme of VS Code.
 */
const DARK_MODERN: ThemeColors = { bodyClassName: 'vscode-dark', background: '#1f1f1f', foreground: '#cccccc' };

/**
 * The default light theme of VS Code.
 */
const LIGHT_MODERN: ThemeColors = { bodyClassName: 'vscode-light', background: '#ffffff', foreground: '#3b3b3b' };

/**
 * The default high-contrast themes of VS Code, by name.
 */
const HIGH_CONTRAST_THEMES: Record<string, HighContrastColors> = {
	'Dark High Contrast': { bodyClassName: 'vscode-high-contrast', background: '#000000', foreground: '#ffffff', contrastBorder: '#6fc3df' },
	'Light High Contrast': { bodyClassName: 'vscode-high-contrast vscode-high-contrast-light', background: '#ffffff', foreground: '#292929', contrastBorder: '#0f4a85' }
};

/**
 * Render a collapsed card of the list in the colours of a theme.
 * @param theme The colours of the theme.
 * @returns The card.
 */
function renderListCard(theme: ThemeColors): HTMLElement {
	const cardBody = withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree')])]));
	const listItem = createResourceListItem('Tree', { subject: cardBody.subject });
	const themeStyle = { '--vscode-editor-background': theme.background, '--vscode-foreground': theme.foreground, '--vscode-contrastBorder': theme.contrastBorder } as React.CSSProperties;

	document.body.className = theme.bodyClassName;

	render(
		<div className="form-editor" style={themeStyle}>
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
 * How far the edge and the shade of a card of the list stand from the editor in a theme, as
 * contrast ratios, rendering the card and clearing it again.
 * @param theme The colours of the theme.
 * @returns The contrast of the edge and that of the shade against the editor.
 */
function cardContrastsIn(theme: ThemeColors): { edge: number; shade: number } {
	const card = getComputedStyle(renderListCard(theme));
	const background = computedColorOf(theme.background);
	const contrasts = { edge: contrastOf(card.borderTopColor, background), shade: contrastOf(card.backgroundColor, background) };

	cleanup();

	return contrasts;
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
});

describe('ResourceCard, in the themes of VS Code', () => {
	it('draws the edge of a card of the list as far from the editor in a light theme as in a dark one, a faint step beyond the shade of the card', () => {
		const dark = cardContrastsIn(DARK_MODERN);
		const light = cardContrastsIn(LIGHT_MODERN);

		expect(dark.edge).toBeGreaterThan(dark.shade);
		expect(light.edge).toBeGreaterThan(light.shade);
		expect(light.edge).toBeLessThan(1.2);
		expect(Math.abs(light.edge - dark.edge)).toBeLessThan(0.02);
	});

	it.each(Object.entries(HIGH_CONTRAST_THEMES))('draws the edge of a card of the list in the contrast border in %s', (_name, theme) => {
		const edge = getComputedStyle(renderListCard(theme)).borderTopColor;

		expect(edge).toBe(computedColorOf(theme.contrastBorder));
	});
});
