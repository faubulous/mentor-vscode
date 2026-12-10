/**
 * What has the focus, as the status line tells it: each kind has its own key hints.
 */
export type StatusLineFocus =
	| 'cardChevron'
	| 'nestedCardChevron'
	| 'headerChevron'
	| 'predicate'
	| 'inferredPredicate'
	| 'valueBox'
	| 'literal'
	| 'addProperty'
	| 'newRow'
	| 'insertionPoint'
	| 'viewTab'
	| 'namespace'
	| 'menu'
	| 'none';
