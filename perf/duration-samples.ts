/**
 * Collects the samples of one measured quantity, e.g. the durations of the runs
 * of a scenario, and summarizes them by nearest-rank percentiles.
 */
export class DurationSamples {
	private readonly _values: number[] = [];

	/**
	 * The number of samples.
	 */
	get count(): number {
		return this._values.length;
	}

	/**
	 * The median of the samples.
	 */
	get median(): number {
		return this.getPercentile(50);
	}

	/**
	 * The 90th percentile of the samples.
	 */
	get p90(): number {
		return this.getPercentile(90);
	}

	/**
	 * The largest sample.
	 */
	get maximum(): number {
		return this._values.length > 0 ? Math.max(...this._values) : Number.NaN;
	}

	/**
	 * Adds a sample.
	 * @param value The sampled value.
	 */
	add(value: number): void {
		this._values.push(value);
	}

	/**
	 * Returns a percentile of the samples by the nearest-rank method.
	 * @param percent The percentile in (0, 100].
	 * @returns The percentile, or NaN without samples.
	 */
	getPercentile(percent: number): number {
		if (this._values.length === 0) {
			return Number.NaN;
		}

		const sorted = [...this._values].sort((a, b) => a - b);
		const rank = Math.ceil(percent / 100 * sorted.length);

		return sorted[Math.max(0, rank - 1)];
	}
}
