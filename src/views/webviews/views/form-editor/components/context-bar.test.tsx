// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWebview } from '@src/utilities/mocks/webview-test-utils';
import { ContextBar } from './context-bar';

/**
 * Renders the bar with a stand-in for the controls of the form.
 * @param visible Whether the bar is shown.
 * @param onActivate Called when the title is activated.
 * @returns The rendered bar.
 */
function renderContextBar(visible: boolean, onActivate: () => void = () => undefined) {
	return renderWebview(<ContextBar visible={visible} title="Plants" iconName="mentor-rdf-ontology" tools={<button type="button">Settings</button>} onActivate={onActivate} />);
}

describe('ContextBar', () => {
	it('names the document and ends with the controls of the form', async () => {
		const onActivate = vi.fn();
		const { container } = renderContextBar(true, onActivate);

		const content = container.querySelector('.context-bar-content')!;

		expect(Array.from(content.children, child => child.textContent)).toEqual(['Plants', 'Settings']);
		expect(content.querySelector('.context-bar-title .resource-icon')).toBeTruthy();

		await userEvent.click(screen.getByTitle('Back to the top'));

		expect(onActivate).toHaveBeenCalled();
	});

	it('stays out of the way while hidden', () => {
		const { container } = renderContextBar(false);

		expect(container.querySelector('.context-bar')?.classList.contains('is-visible')).toBe(false);
		expect(container.querySelector('.context-bar')?.getAttribute('aria-hidden')).toBe('true');
		expect(screen.getByTitle('Back to the top').tabIndex).toBe(-1);
	});
});
