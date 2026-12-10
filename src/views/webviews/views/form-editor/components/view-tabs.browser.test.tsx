import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, cleanup, render, screen } from '@testing-library/react';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { FormEditorView } from '../state/form-editor-view';
import { ViewTabs } from './view-tabs';

/**
 * Render the tabs at the end of a header, after a chevron that stands for the card of the header.
 * @param onEnterView What Ctrl+↓ from a tab does.
 * @returns The views the tabs selected, in order.
 */
function renderTabs(onEnterView: () => boolean = () => false): FormEditorView[] {
	const selected: FormEditorView[] = [];

	function Harness(): React.JSX.Element {
		const [view, setView] = useState<FormEditorView>('content');

		const select = (next: FormEditorView): void => {
			selected.push(next);
			setView(next);
		};

		return (
			<div className="form-editor" style={{ width: 800 }}>
				<header className="document-header">
					<button type="button" className="resource-card-chevron">Header</button>
					<ViewTabs view={view} onChange={select} onEnterView={onEnterView} panelId="panel" end={view === 'content' ? <span className="density-switch">Density</span> : undefined} />
				</header>
			</div>
		);
	}

	render(<Harness />);

	return selected;
}

/**
 * The tab of a view.
 * @param name The name of the tab.
 * @returns The tab.
 */
function tab(name: 'Content' | 'Namespaces'): HTMLElement {
	return screen.getByRole('tab', { name });
}

afterEach(() => {
	cleanup();
});

describe('ViewTabs', () => {
	it('is a tab list of Content and Namespaces, Content selected and the one Tab stop, each tab naming the panel it shows', () => {
		renderTabs();

		expect(screen.getAllByRole('tab').map(element => element.textContent)).toEqual(['Content', 'Namespaces']);
		expect(tab('Content').getAttribute('aria-selected')).toBe('true');
		expect(tab('Namespaces').getAttribute('aria-selected')).toBe('false');
		expect([tab('Content').tabIndex, tab('Namespaces').tabIndex]).toEqual([0, -1]);
		expect(tab('Content').getAttribute('aria-controls')).toBe('panel');
	});

	it('selects the other tab at once by ← and →, and the first and the last by Home and End, the focus moving with the selection', async () => {
		const selected = renderTabs();

		await act(async () => tab('Content').focus());
		await userEvent.keyboard('{ArrowRight}');

		expect(document.activeElement).toBe(tab('Namespaces'));
		expect(tab('Namespaces').getAttribute('aria-selected')).toBe('true');

		await userEvent.keyboard('{ArrowLeft}');
		await userEvent.keyboard('{End}');
		await userEvent.keyboard('{Home}');

		expect(selected).toEqual(['namespaces', 'content', 'namespaces', 'content']);
		expect(document.activeElement).toBe(tab('Content'));
	});

	it('selects a tab by a click', async () => {
		const selected = renderTabs();

		await userEvent.click(tab('Namespaces'));

		expect(selected).toEqual(['namespaces']);
	});

	it('goes into the view by Ctrl+↓ and back to the card of the header by Ctrl+↑', async () => {
		const onEnterView = vi.fn(() => true);

		renderTabs(onEnterView);
		await act(async () => tab('Content').focus());

		expect(await runCommand('focusNextRow')).toBe(true);
		expect(onEnterView).toHaveBeenCalledOnce();

		expect(await runCommand('focusPreviousRow', tab('Content'))).toBe(true);
		expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Header' }));
	});

	it('leaves Ctrl+↓ to the list of the content where the view does not take the focus', async () => {
		renderTabs(() => false);

		expect(await runCommand('focusNextRow', tab('Content'))).toBe(false);
	});

	it('underlines the selected tab on the rule that closes the header across the whole view, and shows the density switch at the end only while the content is shown', async () => {
		renderTabs();

		const strip = document.querySelector<HTMLElement>('.view-tabs')!;
		const rule = getComputedStyle(strip, '::after');

		expect(Math.round(tab('Content').getBoundingClientRect().bottom)).toBe(Math.round(strip.getBoundingClientRect().bottom));
		expect(getComputedStyle(tab('Content')).borderBottomWidth).toBe('2px');
		expect(getComputedStyle(tab('Namespaces')).borderBottomColor).toBe('rgba(0, 0, 0, 0)');
		expect(rule.borderTopWidth).toBe('1px');
		expect(strip.querySelector('.view-tabs-end .density-switch')!.getBoundingClientRect().left).toBeGreaterThan(tab('Namespaces').getBoundingClientRect().right);

		await userEvent.click(tab('Namespaces'));

		expect(strip.querySelector('.density-switch')).toBeNull();
	});
});
