import { describe, expect, it } from 'vitest';
import { ValueInputSelection } from './value-input-selection';

/**
 * The anchor, the caret and the range of a selection, compared at once.
 */
function partsOf(selection: ValueInputSelection) {
	return { anchor: selection.anchor, caret: selection.caret, start: selection.start, end: selection.end, isEmpty: selection.isEmpty };
}

describe('ValueInputSelection', () => {
	it('moves the caret from gap to gap, kept within the box', () => {
		expect(partsOf(ValueInputSelection.at(1).movedBy(1, false, 3))).toEqual({ anchor: 2, caret: 2, start: 2, end: 2, isEmpty: true });
		expect(ValueInputSelection.at(0).movedBy(-1, false, 3).caret).toBe(0);
		expect(ValueInputSelection.at(3).movedBy(1, false, 3).caret).toBe(3);
	});

	it('extends the selection from its anchor, either way, and shrinks it back', () => {
		const back = ValueInputSelection.at(2).movedBy(-1, true, 3).movedBy(-1, true, 3);

		expect(partsOf(back)).toEqual({ anchor: 2, caret: 0, start: 0, end: 2, isEmpty: false });
		expect(back.includes(0)).toBe(true);
		expect(back.includes(1)).toBe(true);
		expect(back.includes(2)).toBe(false);
		expect(partsOf(back.movedBy(1, true, 3).movedBy(1, true, 3))).toEqual({ anchor: 2, caret: 2, start: 2, end: 2, isEmpty: true });
	});

	it('collapses a selection to its side in the direction of an arrow without Shift, the caret moving no further', () => {
		const selection = new ValueInputSelection(1, 3);

		expect(partsOf(selection.movedBy(-1, false, 4))).toEqual({ anchor: 1, caret: 1, start: 1, end: 1, isEmpty: true });
		expect(partsOf(selection.movedBy(1, false, 4))).toEqual({ anchor: 3, caret: 3, start: 3, end: 3, isEmpty: true });
	});

	it('puts the caret into a gap, selecting from the anchor with Shift, as Home, End and a click do', () => {
		expect(partsOf(ValueInputSelection.at(2).movedTo(0, true, 3))).toEqual({ anchor: 2, caret: 0, start: 0, end: 2, isEmpty: false });
		expect(partsOf(ValueInputSelection.at(2).movedTo(9, false, 3))).toEqual({ anchor: 3, caret: 3, start: 3, end: 3, isEmpty: true });
	});

	it('selects every value, moves with the values it holds, and keeps within a box that lost values', () => {
		expect(partsOf(ValueInputSelection.all(3))).toEqual({ anchor: 0, caret: 3, start: 0, end: 3, isEmpty: false });
		expect(partsOf(new ValueInputSelection(1, 2).shiftedBy(1))).toEqual({ anchor: 2, caret: 3, start: 2, end: 3, isEmpty: false });
		expect(partsOf(new ValueInputSelection(1, 4).clampedTo(2))).toEqual({ anchor: 1, caret: 2, start: 1, end: 2, isEmpty: false });
	});
});
