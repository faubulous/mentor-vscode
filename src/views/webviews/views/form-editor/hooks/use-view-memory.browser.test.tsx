import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useViewMemory, ViewMemory } from './use-view-memory';

/**
 * Two views of a test, shown one at a time.
 */
type TestView = 'first' | 'second';

/**
 * Render two views in a scroll container, as the form shows its tabs and its sections: a tall first
 * view of buttons, drawn but hidden while the second is shown, and a short second view of buttons.
 * @returns What the views are shown with, and the scroll container.
 */
function renderViews(): { memory: () => ViewMemory<TestView>; scroller: HTMLElement } {
	let control: ViewMemory<TestView> | undefined;

	function Harness(): React.JSX.Element {
		const [view, setView] = useState<TestView>('first');
		const [scroller, setScroller] = useState<HTMLDivElement | null>(null);

		control = useViewMemory(view, setView, scroller);

		return (
			<div ref={setScroller} data-testid="scroller" style={{ height: 200, overflow: 'auto' }}>
				<div ref={control.panelRef}>
					<div style={view === 'first' ? {} : { height: 0, overflow: 'hidden', visibility: 'hidden' }}>
						{Array.from({ length: 40 }, (_, index) => <button key={index} type="button" style={{ display: 'block', height: 40 }}>Item {index}</button>)}
					</div>
					{view === 'second' && <button type="button">Second</button>}
				</div>
			</div>
		);
	}

	render(<Harness />);

	return { memory: () => control!, scroller: screen.getByTestId('scroller') };
}

afterEach(() => {
	cleanup();
});

describe('useViewMemory', () => {
	it('shows a view selected the first time from its top, and one selected again where it was scrolled', async () => {
		const { memory, scroller } = renderViews();

		act(() => {
			scroller.scrollTop = 600;
		});

		await act(async () => memory().select('second'));

		expect(scroller.scrollTop).toBe(0);

		await act(async () => memory().select('first'));

		expect(scroller.scrollTop).toBe(600);
	});

	it('puts the focus back where it was in a view shown again, and not into a view that never had it', async () => {
		const { memory } = renderViews();
		const item = screen.getByRole('button', { name: 'Item 3' });

		act(() => item.focus());
		await act(async () => memory().select('second'));

		expect(memory().focusRemembered()).toBe(false);

		await act(async () => memory().select('first'));

		expect(memory().focusRemembered()).toBe(true);
		expect(document.activeElement).toBe(item);
	});

	it('does not put the focus back on what is hidden now', async () => {
		const { memory } = renderViews();
		const item = screen.getByRole('button', { name: 'Item 3' });

		act(() => item.focus());
		item.style.display = 'none';

		expect(memory().focusRemembered()).toBe(false);
	});
});
