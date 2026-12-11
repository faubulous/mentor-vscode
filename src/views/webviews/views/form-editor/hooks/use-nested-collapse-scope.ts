import { useCallback, useEffect, useRef, useState } from 'react';
import { NestedCardsCollapse, useNestedCardsCollapse } from '../state/nested-cards-collapse-context';

/**
 * What the nested cards inside an element are asked, and what asks them: Expand All and Collapse
 * All of a row or a nested card, which act on the nested cards inside it alone.
 */
export interface NestedCollapseScope {
	/**
	 * What the nested cards inside the element are asked, which the element provides to them.
	 */
	value: NestedCardsCollapse;

	/**
	 * Ask every nested card inside the element to collapse, or to expand.
	 * @param collapsed Whether the cards collapse.
	 */
	collapseAll: (collapsed: boolean) => void;
}

/**
 * Keep what the nested cards inside an element are asked: what the cards around it ask, which the
 * element passes on, and what its own Expand All and Collapse All ask, for its cards alone.
 * @returns The scope.
 */
export function useNestedCollapseScope(): NestedCollapseScope {
	const outer = useNestedCardsCollapse();
	const [value, setValue] = useState<NestedCardsCollapse>(outer);
	const followed = useRef(outer.revision);

	// A request of the cards around the element reaches the cards inside it as well.
	useEffect(() => {
		if (outer.revision !== followed.current) {
			followed.current = outer.revision;
			setValue(current => ({ collapsed: outer.collapsed, revision: current.revision + 1 }));
		}
	}, [outer]);

	const collapseAll = useCallback((collapsed: boolean): void => {
		setValue(current => ({ collapsed, revision: current.revision + 1 }));
	}, []);

	return { value, collapseAll };
}
