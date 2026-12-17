import { describe, expect, it } from 'vitest';
import { act, render } from '@testing-library/react';
import { useState } from 'react';
import { useRenameFocus } from './use-rename-focus';

/**
 * The cards of a list, drawn by the keys of their blocks, each with a title button and a text.
 */
interface CardsProps {
	/**
	 * The keys of the blocks.
	 */
	keys: readonly string[];

	/**
	 * Called with what takes the focus over from one card to that of a renamed resource.
	 */
	onReady: (keepFocus: (key: string, renamedKey: string) => void) => void;
}

/**
 * A list of cards, keyed by their blocks as the form keys them.
 * @param props The keys and what is told the hook.
 * @returns The list.
 */
function Cards({ keys, onReady }: CardsProps): React.JSX.Element {
	const [root, setRoot] = useState<HTMLDivElement | null>(null);

	onReady(useRenameFocus(root));

	return (
		<div ref={setRoot}>
			{keys.map(key => (
				<div key={key} data-block-id={key}>
					<button type="button" aria-label="Expand">⌄</button>
					<textarea aria-label="Value 1" defaultValue="Oak tree" />
				</div>
			))}
		</div>
	);
}

/**
 * Render the cards and give what takes the focus over.
 * @param keys The keys of the blocks.
 * @returns The rendered cards, a rerender with other keys, and the hook.
 */
function renderCards(keys: readonly string[]) {
	let keepFocus: (key: string, renamedKey: string) => void = () => undefined;
	const onReady = (callback: typeof keepFocus): void => {
		keepFocus = callback;
	};
	const result = render(<Cards keys={keys} onReady={onReady} />);

	return { ...result, keepFocus: () => keepFocus, rerenderWith: (next: readonly string[]) => act(() => result.rerender(<Cards keys={next} onReady={onReady} />)) };
}

describe('useRenameFocus', () => {
	it('gives the focus to the same element of the card drawn anew under the new key, with the caret where it stood', async () => {
		const cards = renderCards(['ex:A', 'ex:NewResource']);
		const text = cards.container.querySelector<HTMLTextAreaElement>('[data-block-id="ex:NewResource"] textarea')!;

		text.focus();
		text.setSelectionRange(3, 3);
		cards.keepFocus()('ex:NewResource', 'ex:OakTree');
		await cards.rerenderWith(['ex:A', 'ex:OakTree']);

		await expect.poll(() => document.activeElement?.closest('[data-block-id]')?.getAttribute('data-block-id')).toBe('ex:OakTree');
		expect(document.activeElement?.getAttribute('aria-label')).toBe('Value 1');
		expect((document.activeElement as HTMLTextAreaElement).selectionStart).toBe(3);
	});

	it('leaves the focus where it went when it moved on before the card was drawn anew', async () => {
		const cards = renderCards(['ex:A', 'ex:NewResource']);

		cards.container.querySelector<HTMLTextAreaElement>('[data-block-id="ex:NewResource"] textarea')!.focus();
		cards.keepFocus()('ex:NewResource', 'ex:OakTree');
		cards.container.querySelector<HTMLButtonElement>('[data-block-id="ex:A"] button')!.focus();
		await cards.rerenderWith(['ex:A', 'ex:OakTree']);

		expect(document.activeElement?.closest('[data-block-id]')?.getAttribute('data-block-id')).toBe('ex:A');
	});

	it('takes nothing over where the focus is not in the card of the renamed resource', async () => {
		const cards = renderCards(['ex:A', 'ex:NewResource']);

		cards.container.querySelector<HTMLButtonElement>('[data-block-id="ex:A"] button')!.focus();
		cards.keepFocus()('ex:NewResource', 'ex:OakTree');
		await cards.rerenderWith(['ex:A', 'ex:OakTree']);

		expect(document.activeElement?.closest('[data-block-id]')?.getAttribute('data-block-id')).toBe('ex:A');
	});
});
