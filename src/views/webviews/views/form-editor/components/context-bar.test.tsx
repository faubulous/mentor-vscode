// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderWebview } from '@src/utilities/mocks/webview-test-utils';
import { ContextBar } from './context-bar';

describe('ContextBar', () => {
	it('shows what it holds while visible', () => {
		const { container } = renderWebview(<ContextBar visible><button type="button">Plants</button></ContextBar>);

		expect(container.querySelector('.context-bar.is-visible > .context-bar-content')?.textContent).toBe('Plants');
		expect(container.querySelector('.context-bar')?.getAttribute('aria-hidden')).toBeNull();
	});

	it('stays out of the way while hidden', () => {
		const { container } = renderWebview(<ContextBar visible={false}><button type="button">Plants</button></ContextBar>);

		expect(container.querySelector('.context-bar')?.classList.contains('is-visible')).toBe(false);
		expect(container.querySelector('.context-bar')?.getAttribute('aria-hidden')).toBe('true');
	});
});
