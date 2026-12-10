import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { FormEditorView } from '../state/form-editor-view';
import { NamespaceList } from '../components/namespace-list';
import { useViewTabs, ViewTabsControl } from './use-view-tabs';

/**
 * Render two views in a scroll container, as the form shows them: a tall content of buttons, drawn
 * but hidden while the namespaces are shown, and the namespaces.
 * @returns What the tabs do, and the scroll container.
 */
function renderViews(): { tabs: () => ViewTabsControl; scroller: HTMLElement } {
	let control: ViewTabsControl | undefined;

	function Harness(): React.JSX.Element {
		const [view, setView] = useState<FormEditorView>('content');
		const [scroller, setScroller] = useState<HTMLDivElement | null>(null);

		control = useViewTabs(view, setView, scroller);

		return (
			<div ref={setScroller} data-testid="scroller" style={{ height: 200, overflow: 'auto' }}>
				<div ref={control.panelRef}>
					<div style={view === 'content' ? {} : { height: 0, overflow: 'hidden', visibility: 'hidden' }}>
						{Array.from({ length: 40 }, (_, index) => <button key={index} type="button" style={{ display: 'block', height: 40 }}>Item {index}</button>)}
					</div>
					{view === 'namespaces' && <NamespaceList namespaces={[{ prefix: 'ex', iri: 'http://example.org/' }]} version={1} />}
				</div>
			</div>
		);
	}

	render(<Harness />);

	return { tabs: () => control!, scroller: screen.getByTestId('scroller') };
}

afterEach(() => {
	cleanup();
});

describe('useViewTabs', () => {
	it('shows a view selected the first time from its top, and one selected again where it was scrolled', async () => {
		const { tabs, scroller } = renderViews();

		act(() => {
			scroller.scrollTop = 600;
		});

		await act(async () => tabs().select('namespaces'));

		expect(scroller.scrollTop).toBe(0);

		await act(async () => tabs().select('content'));

		expect(scroller.scrollTop).toBe(600);
	});

	it('puts the focus back where it was in a view when it is entered again, and on the first namespace in a namespaces view not entered yet', async () => {
		const { tabs } = renderViews();
		const item = screen.getByRole('button', { name: 'Item 3' });

		act(() => item.focus());
		await act(async () => tabs().select('namespaces'));
		await Promise.all(Array.from(document.querySelectorAll('vscode-textfield'), field => (field as unknown as { updateComplete: Promise<unknown> }).updateComplete));

		expect(tabs().enterView()).toBe(true);
		expect((document.activeElement as HTMLInputElement | null)?.value).toBe('ex');

		await act(async () => tabs().select('content'));

		expect(tabs().enterView()).toBe(true);
		expect(document.activeElement).toBe(item);
	});

	it('leaves the content not entered yet to its list, which takes Ctrl+↓ from the tabs', () => {
		const { tabs } = renderViews();

		expect(tabs().enterView()).toBe(false);
	});
});
