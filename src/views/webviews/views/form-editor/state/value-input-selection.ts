/**
 * The caret and the selection of a box of values, as in a text input whose characters are the
 * values: the caret stands in a gap, counted from the gap before the first value, and the selection
 * runs from the gap it was started in, its anchor, to the caret. Immutable: every move returns the
 * next selection.
 */
export class ValueInputSelection {
	/**
	 * Create a selection.
	 * @param anchor The gap the selection was started in.
	 * @param caret The gap the caret stands in.
	 */
	constructor(readonly anchor: number, readonly caret: number) { }

	/**
	 * The caret in a gap, selecting nothing.
	 * @param gap The gap.
	 * @returns The selection.
	 */
	static at(gap: number): ValueInputSelection {
		return new ValueInputSelection(gap, gap);
	}

	/**
	 * Every value of a box selected, the caret after the last one.
	 * @param count The number of values.
	 * @returns The selection.
	 */
	static all(count: number): ValueInputSelection {
		return new ValueInputSelection(0, count);
	}

	/**
	 * The place of the first value selected.
	 */
	get start(): number {
		return Math.min(this.anchor, this.caret);
	}

	/**
	 * The place after the last value selected.
	 */
	get end(): number {
		return Math.max(this.anchor, this.caret);
	}

	/**
	 * Whether no value is selected.
	 */
	get isEmpty(): boolean {
		return this.anchor === this.caret;
	}

	/**
	 * Indicate whether a value is selected.
	 * @param position The place of the value among the values.
	 * @returns `true` for a value in the selection.
	 */
	includes(position: number): boolean {
		return position >= this.start && position < this.end;
	}

	/**
	 * Move the caret by a value, as an arrow does: with `extend` the selection grows or shrinks
	 * from its anchor; without it, a selection collapses to its side in the direction of the move,
	 * and the caret moves on only where nothing was selected.
	 * @param step `-1` back, `1` forward.
	 * @param extend Whether the selection is extended, as Shift does.
	 * @param count The number of values.
	 * @returns The next selection.
	 */
	movedBy(step: -1 | 1, extend: boolean, count: number): ValueInputSelection {
		if (!extend && !this.isEmpty) {
			return ValueInputSelection.at(step < 0 ? this.start : this.end);
		}

		return this.movedTo(this.caret + step, extend, count);
	}

	/**
	 * Put the caret in a gap, as Home, End or a click does: with `extend` the selection runs from its
	 * anchor to the gap.
	 * @param gap The gap, kept within the box.
	 * @param extend Whether the selection is extended, as Shift does.
	 * @param count The number of values.
	 * @returns The next selection.
	 */
	movedTo(gap: number, extend: boolean, count: number): ValueInputSelection {
		const caret = Math.max(0, Math.min(gap, count));

		return new ValueInputSelection(extend ? this.anchor : caret, caret);
	}

	/**
	 * The selection after the values it holds moved one place, as Alt with an arrow moves them.
	 * @param step `-1` back, `1` forward.
	 * @returns The next selection.
	 */
	shiftedBy(step: -1 | 1): ValueInputSelection {
		return new ValueInputSelection(this.anchor + step, this.caret + step);
	}

	/**
	 * The selection kept within a box whose number of values changed.
	 * @param count The number of values.
	 * @returns The selection.
	 */
	clampedTo(count: number): ValueInputSelection {
		return new ValueInputSelection(Math.min(this.anchor, count), Math.min(this.caret, count));
	}
}
