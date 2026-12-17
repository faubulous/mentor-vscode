/**
 * What has the focus, as the status line tells it: each kind has its own key hints.
 */
export type StatusLineFocus =
	| 'cardChevron'
	| 'nestedCardChevron'
	| 'predicate'
	| 'inferredPredicate'
	| 'valueBox'
	| 'literal'
	| 'unwrittenLiteral'
	| 'addProperty'
	| 'newRow'
	| 'insertionPoint'
	| 'headerControl'
	| 'sectionList'
	| 'namespace'
	| 'menu'
	| 'none';
