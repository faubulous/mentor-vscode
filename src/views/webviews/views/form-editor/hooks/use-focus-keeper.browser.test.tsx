import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { useFocusKeeper } from './use-focus-keeper';

/**
 * What the form of a test draws: the cards of its blocks, whether the nested card of the first card
 * is drawn, and a counter that draws the row of the first card anew when it changes.
 */
interface TestFormData {
	cards: string[];
	nested: boolean;
	rowKey: number;
}

/**
 * Render a form of cards in blocks, as the form editor draws them, with the focus keeper on its root.
 * @returns What changes the form.
 */
function renderForm(): { change: (changes: Partial<TestFormData>) => void } {
	let change: (changes: Partial<TestFormData>) => void = () => undefined;

	function Harness(): React.JSX.Element {
		const [root, setRoot] = useState<HTMLDivElement | null>(null);
		const [data, setData] = useState<TestFormData>({ cards: ['a', 'b', 'c'], nested: true, rowKey: 0 });

		change = changes => setData(current => ({ ...current, ...changes }));
		useFocusKeeper(root);

		return (
			<div ref={setRoot}>
				{data.cards.map((card, index) => (
					<div key={card} data-block-id={card}>
						<article className="resource-card" data-resource-id={card}>
							<button type="button" className="card-expander">Expand {card}</button>
							{index === 0 && (
								<div key={data.rowKey} className="statement-line" data-predicate="http://example.org/value">
									<div className="statement-cells">
										<div className="statement-values">
											<textarea className="literal-field-input" aria-label={`Value ${data.rowKey}`} />
											{data.nested && (
												<div className="resource-card is-nested" data-resource-id="_:b1">
													<button type="button" className="card-expander">Expand nested</button>
													<input aria-label="Nested value" />
												</div>
											)}
										</div>
									</div>
								</div>
							)}
						</article>
					</div>
				))}
			</div>
		);
	}

	render(<Harness />);

	return { change: changes => act(() => change(changes)) };
}

afterEach(() => {
	cleanup();
});

describe('useFocusKeeper', () => {
	it('moves the focus to the field of the row drawn anew', async () => {
		const { change } = renderForm();

		screen.getByLabelText('Value 0').focus();
		change({ rowKey: 1 });

		await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Value 1')));
	});

	it('moves the focus out of a removed nested card to the field of its row', async () => {
		const { change } = renderForm();

		screen.getByLabelText('Nested value').focus();
		change({ nested: false });

		await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Value 0')));
	});

	it('moves the focus out of a removed card to the expander of the card after it', async () => {
		const { change } = renderForm();

		screen.getByText('Expand b').focus();
		change({ cards: ['a', 'c'] });

		await waitFor(() => expect(document.activeElement).toBe(screen.getByText('Expand c')));
	});

	it('moves the focus out of the removed last card to the expander of the card before it', async () => {
		const { change } = renderForm();

		screen.getByText('Expand c').focus();
		change({ cards: ['a', 'b'] });

		await waitFor(() => expect(document.activeElement).toBe(screen.getByText('Expand b')));
	});

	it('leaves the focus where it was moved on purpose before its element went', async () => {
		const { change } = renderForm();

		screen.getByText('Expand b').focus();
		screen.getByText('Expand a').focus();
		change({ cards: ['a', 'c'] });

		await new Promise(resolve => requestAnimationFrame(resolve));

		expect(document.activeElement).toBe(screen.getByText('Expand a'));
	});

	it('does not bring back the focus left beside the fields', async () => {
		const { change } = renderForm();

		screen.getByText('Expand b').focus();
		(document.activeElement as HTMLElement).blur();
		change({ cards: ['a', 'c'] });

		await new Promise(resolve => requestAnimationFrame(resolve));

		expect(document.activeElement).toBe(document.body);
	});
});
