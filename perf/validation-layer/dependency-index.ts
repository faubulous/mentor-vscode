import * as rdfjs from '@rdfjs/types';
import { TermKey } from './term-key';

/**
 * Records which statement patterns the validation of each (shape, focus node)
 * pair read, and finds the pairs a changed statement affects.
 */
export class DependencyIndex {
	private readonly _pairsByPattern = new Map<string, number[]>();

	private readonly _patternsByPair = new Map<number, string[]>();

	/**
	 * The number of distinct recorded patterns.
	 */
	get patternCount(): number {
		return this._pairsByPattern.size;
	}

	/**
	 * The number of (pattern, pair) records.
	 */
	get recordCount(): number {
		let count = 0;

		for (const patterns of this._patternsByPair.values()) {
			count += patterns.length;
		}

		return count;
	}

	/**
	 * Replaces the patterns recorded for a pair.
	 * @param pairId The id of the pair.
	 * @param patterns The pattern keys its validation read.
	 */
	set(pairId: number, patterns: Iterable<string>): void {
		this.remove(pairId);

		const patternList = [...patterns];

		for (const pattern of patternList) {
			const pairs = this._pairsByPattern.get(pattern);

			if (pairs) {
				pairs.push(pairId);
			} else {
				this._pairsByPattern.set(pattern, [pairId]);
			}
		}

		this._patternsByPair.set(pairId, patternList);
	}

	/**
	 * Removes the patterns recorded for a pair.
	 * @param pairId The id of the pair.
	 */
	remove(pairId: number): void {
		const patterns = this._patternsByPair.get(pairId);

		if (!patterns) {
			return;
		}

		for (const pattern of patterns) {
			const pairs = this._pairsByPattern.get(pattern)!;
			const index = pairs.indexOf(pairId);

			if (index >= 0) {
				pairs.splice(index, 1);
			}

			if (pairs.length === 0) {
				this._pairsByPattern.delete(pattern);
			}
		}

		this._patternsByPair.delete(pairId);
	}

	/**
	 * Adds the pairs whose recorded patterns match a statement to a set.
	 * @param quad The added or removed statement.
	 * @param affected The set to add the pair ids to.
	 */
	collectAffected(quad: rdfjs.Quad, affected: Set<number>): void {
		for (const pattern of TermKey.ofMatchingPatterns(quad)) {
			const pairs = this._pairsByPattern.get(pattern);

			if (pairs) {
				for (const pairId of pairs) {
					affected.add(pairId);
				}
			}
		}
	}

	/**
	 * Counts the recorded patterns by which positions are bound, e.g. `s p -`.
	 * @returns The number of distinct patterns per shape of pattern.
	 */
	countPatternShapes(): Map<string, number> {
		const counts = new Map<string, number>();

		for (const pattern of this._pairsByPattern.keys()) {
			const parts = pattern.split(TermKey.SEPARATOR);
			const shape = parts.length === 3 ? parts.map((part, index) => part === '' ? '-' : 'spo'[index]).join(' ') : pattern;

			counts.set(shape, (counts.get(shape) ?? 0) + 1);
		}

		return counts;
	}

	/**
	 * Removes every record.
	 */
	clear(): void {
		this._pairsByPattern.clear();
		this._patternsByPair.clear();
	}
}
