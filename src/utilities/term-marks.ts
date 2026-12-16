import { TermCardinality, TermRelevanceData } from '@src/services/vocabulary/term-search';

/**
 * The marks a suggested term shows after its label, which tell why it is offered where it stands:
 * that the schema requires it, how often a resource may have it, how often the document uses it,
 * and that the resource has as many values as allowed. The pickers of the form editor and the
 * completion of the text editor show the same marks.
 */
export class TermMarks {
	/**
	 * The mark of a predicate the schema requires that the resource does not have yet.
	 */
	static readonly REQUIRED = 'required';

	/**
	 * The mark of a predicate the resource has as many values of as the schema allows.
	 */
	static readonly AT_MAXIMUM = 'max reached';

	/**
	 * Get the marks of a term, in the order they are shown: required or at its maximum, then how
	 * often a resource may have it, then how often the document uses it.
	 * @param relevance How relevant the term is, as the search told it.
	 * @returns The marks; none where nothing is told.
	 */
	static getMarks(relevance: Partial<TermRelevanceData>): string[] {
		const marks: string[] = [];

		if (relevance.atMaximum) {
			marks.push(TermMarks.AT_MAXIMUM);
		} else if (relevance.relevance === 'required') {
			marks.push(TermMarks.REQUIRED);
		}

		if (relevance.cardinality) {
			marks.push(TermMarks.formatCardinality(relevance.cardinality));
		}

		if (relevance.usageCount !== undefined && relevance.usageCount > 0) {
			marks.push(TermMarks.formatUsageCount(relevance.usageCount));
		}

		return marks;
	}

	/**
	 * Format how often a resource may have a predicate, as in UML: `1..1`, `0..1`, `1..*`.
	 * @param cardinality The least and greatest number of values.
	 * @returns The text.
	 */
	static formatCardinality(cardinality: TermCardinality): string {
		return `${cardinality.min ?? 0}..${cardinality.max ?? '*'}`;
	}

	/**
	 * Format how often the document uses a term, as `12×`.
	 * @param usageCount The number of uses.
	 * @returns The text.
	 */
	static formatUsageCount(usageCount: number): string {
		return `${usageCount}×`;
	}
}
