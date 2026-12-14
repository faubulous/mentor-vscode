/**
 * Properties of the {@link CardUsage} component.
 */
export interface CardUsageProps {
	/**
	 * How often the document uses the resource.
	 */
	count: number;

	/**
	 * Shows where the resource is used; absent where the count only reads.
	 */
	onShowUsages?: () => void;
}

/**
 * How often the document uses the resource of a card, in its title bar: the count and the word,
 * which a narrow card leaves out, telling it in the title instead. Where the usages can be shown,
 * the count is a link that shows them, as the usage count over a definition in the text editor
 * does.
 * @param props The number of usages and what shows them.
 * @returns The count.
 */
export function CardUsage({ count, onShowUsages }: CardUsageProps): React.JSX.Element {
	const word = count === 1 ? 'usage' : 'usages';
	const content = <>{count}<span className="card-usage-word"> {word}</span></>;

	if (onShowUsages) {
		return (
			<button type="button" className="card-usage is-link" tabIndex={-1} aria-label={`Show ${count} ${word}`} title={`Show ${count} ${word}`} onClick={onShowUsages}>
				{content}
			</button>
		);
	}

	return (
		<span className="card-usage" title={`${count} ${word}`}>
			{content}
		</span>
	);
}
