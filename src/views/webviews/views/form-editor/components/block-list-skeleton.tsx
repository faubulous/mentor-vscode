/**
 * Properties of the {@link BlockListSkeleton} component.
 */
export interface BlockListSkeletonProps {
	/**
	 * The offset of the skeleton from the top of the list.
	 */
	top: number;

	/**
	 * The height of the skeleton.
	 */
	height: number;

	/**
	 * The height of each card of the skeleton, with the room under it.
	 */
	rowHeight: number;

	/**
	 * Whether the cards end on the bottom edge of the skeleton, as above the rows drawn, rather than
	 * start on its top edge, as below them.
	 */
	endsOnRows: boolean;
}

/**
 * The outlines of collapsed cards where the list draws no rows, above and below the rows of its
 * window. The compositor scrolls ahead of the rows the list draws, and a fast scroll or a jump of
 * the scrollbar would show the empty list there: the outlines show where cards will be until they
 * are drawn.
 * @param props Where the skeleton lies and the height of its cards.
 * @returns The skeleton, or nothing where it has no height.
 */
export function BlockListSkeleton({ top, height, rowHeight, endsOnRows }: BlockListSkeletonProps): React.JSX.Element | null {
	if (height <= 0 || rowHeight <= 0) {
		return null;
	}

	const style = {
		top,
		height,
		'--skeleton-row': `${rowHeight}px`,
		'--skeleton-phase': `${endsOnRows ? height % rowHeight : 0}px`
	} as React.CSSProperties;

	return <div className="block-list-skeleton" aria-hidden="true" style={style} />;
}
