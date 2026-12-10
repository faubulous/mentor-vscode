import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { act, cleanup, render, screen } from '@testing-library/react';
import { runCommand } from '@src/utilities/mocks/webview-test-utils';
import { FormEditorView } from '../state/form-editor-view';
import { ViewTabs } from './view-tabs';

/**
 * Render the tabs at the end of a header.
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
function tab(name: 'Content' | 'Document settings'): HTMLElement {
	return screen.getByRole('tab', { name });
}

afterEach(() => {
	cleanup();
});

describe('ViewTabs', () => {
	it('is a tab list of the document settings, an icon named by its tooltip, and Content, Content selected and the one Tab stop, each tab naming the panel it shows', () => {
		renderTabs();

		const settings = tab('Document settings');

		expect(screen.getAllByRole('tab')).toEqual([settings, tab('Content')]);
		expect(settings.textContent).toBe('');
		expect(settings.title).toBe('Document settings');
		expect((settings.querySelector('vscode-icon') as unknown as { name: string }).name).toBe('settings');
		expect(tab('Content').getAttribute('aria-selected')).toBe('true');
		expect(settings.getAttribute('aria-selected')).toBe('false');
		expect([settings.tabIndex, tab('Content').tabIndex]).toEqual([-1, 0]);
		expect(tab('Content').getAttribute('aria-controls')).toBe('panel');
	});

	it('selects the other tab at once by ← and →, and the first and the last by Home and End, the focus moving with the selection', async () => {
		const selected = renderTabs();

		await act(async () => tab('Content').focus());
		await userEvent.keyboard('{ArrowLeft}');

		expect(document.activeElement).toBe(tab('Document settings'));
		expect(tab('Document settings').getAttribute('aria-selected')).toBe('true');

		await userEvent.keyboard('{ArrowRight}');
		await userEvent.keyboard('{Home}');
		await userEvent.keyboard('{End}');

		expect(selected).toEqual(['settings', 'content', 'settings', 'content']);
		expect(document.activeElement).toBe(tab('Content'));
	});

	it('selects a tab by a click', async () => {
		const selected = renderTabs();

		await userEvent.click(tab('Document settings'));

		expect(selected).toEqual(['settings']);
	});

	it('goes into the view by Ctrl+↓', async () => {
		const onEnterView = vi.fn(() => true);

		renderTabs(onEnterView);
		await act(async () => tab('Content').focus());

		expect(await runCommand('focusNextRow')).toBe(true);
		expect(onEnterView).toHaveBeenCalledOnce();
	});

	it('leaves Ctrl+↓ to the list of the content where the view does not take the focus', async () => {
		renderTabs(() => false);

		expect(await runCommand('focusNextRow', tab('Content'))).toBe(false);
	});

	it('fills the selected tab, a box with round corners and no underline, above the line that closes the header across the whole view, and shows the density switch at the end only while the content is shown', async () => {
		renderTabs();

		const strip = document.querySelector<HTMLElement>('.view-tabs')!;
		const line = getComputedStyle(strip, '::after');
		const content = getComputedStyle(tab('Content'));
		const settings = tab('Document settings').getBoundingClientRect();

		expect(content.backgroundColor).not.toBe(getComputedStyle(tab('Document settings')).backgroundColor);
		expect([content.borderTopLeftRadius, content.borderBottomWidth]).toEqual(['4px', '0px']);
		expect([settings.width, settings.height, tab('Content').getBoundingClientRect().height]).toEqual([22, 22, 22]);
		expect(tab('Content').getBoundingClientRect().left - settings.right).toBe(2);
		expect(line.borderTopWidth).toBe('1px');
		expect(strip.getBoundingClientRect().bottom - tab('Content').getBoundingClientRect().bottom).toBe(8);
		expect(strip.querySelector('.view-tabs-end .density-switch')!.getBoundingClientRect().left).toBeGreaterThan(tab('Content').getBoundingClientRect().right);

		await userEvent.click(tab('Document settings'));

		expect(strip.querySelector('.density-switch')).toBeNull();
	});
});
