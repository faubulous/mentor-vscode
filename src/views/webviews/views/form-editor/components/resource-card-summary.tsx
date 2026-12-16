import { ResourceCardSummaryData } from '../form-editor-model';

/**
 * Properties of the {@link ResourceCardSummary} component.
 */
export interface ResourceCardSummaryProps {
	/**
	 * The statements of the blank node.
	 */
	summary: readonly ResourceCardSummaryData[];
}

/**
 * The statements of a blank node without a label, muted, where the title bar of its card shows a
 * label otherwise: each predicate with its values after it, the statements one after another on
 * one line, cut where it runs out of room.
 * @param props The statements.
 * @returns The summary.
 */
export function ResourceCardSummary({ summary }: ResourceCardSummaryProps): React.JSX.Element {
	return (
		<span className="resource-card-summary">
			{summary.map((statement, index) => (
				<span key={index} className="resource-card-summary-statement">
					<span className="resource-card-summary-predicate">{statement.predicate}</span>
					{' '}
					{statement.values.join(', ')}
				</span>
			))}
		</span>
	);
}
