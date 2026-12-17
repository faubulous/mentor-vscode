import { useEffect, useState } from 'react';
import { Term } from '@rdfjs/types';
import { StatusLineFocus } from '../state/status-line-focus';

/**
 * The attribute that gives the IRI the status line shows for an element: of a predicate, a
 * resource value or the title bar of a card.
 */
export const STATUS_LINE_IRI_ATTRIBUTE = 'data-status-iri';

/**
 * The attributes that give the status line the IRI of an element.
 * @param term The term the element stands for; one that is no IRI gives none.
 * @returns The attributes.
 */
export function getStatusLineAttributes(term: Term | undefined): { [STATUS_LINE_IRI_ATTRIBUTE]?: string } {
	return term?.termType === 'NamedNode' ? { [STATUS_LINE_IRI_ATTRIBUTE]: term.value } : {};
}

/**
 * What the status line describes: what has the focus, and the IRI under the pointer or, with none
 * there, of the element with the focus.
 */
export interface StatusLineSubject {
	/**
	 * What has the focus; `undefined` where it is on something without hints.
	 */
	focus: StatusLineFocus | undefined;

	/**
	 * The IRI to show in the details, if any.
	 */
	iri: string | undefined;
}

/**
 * Follow the focus and the pointer for the status line: the kind of the element with the focus
 * gives the key hints, and the IRI under the pointer, or else of the element with the focus, gives
 * the details. Keys and clicks refresh both, as they move the caret of a value box without moving
 * the focus.
 * @returns What the status line describes.
 */
export function useStatusLineSubject(): StatusLineSubject {
	const [focused, setFocused] = useState<Element | null>(null);
	const [hovered, setHovered] = useState<string>();
	const [, setTick] = useState(0);

	useEffect(() => {
		const refresh = (): void => {
			setFocused(_activeElement());
			setTick(tick => tick + 1);
		};

		const handleFocusOut = (event: FocusEvent): void => {
			if (!event.relatedTarget) {
				setFocused(null);
			}
		};

		const handlePointerOver = (event: PointerEvent): void => {
			const element = event.target instanceof Element ? event.target.closest(`[${STATUS_LINE_IRI_ATTRIBUTE}]`) : null;

			setHovered(element?.getAttribute(STATUS_LINE_IRI_ATTRIBUTE) ?? undefined);
		};

		const handlePointerLeave = (): void => setHovered(undefined);

		refresh();
		document.addEventListener('focusin', refresh);
		document.addEventListener('focusout', handleFocusOut);
		document.addEventListener('keyup', refresh);
		document.addEventListener('pointerup', refresh);
		document.addEventListener('pointerover', handlePointerOver);
		document.documentElement.addEventListener('pointerleave', handlePointerLeave);

		return () => {
			document.removeEventListener('focusin', refresh);
			document.removeEventListener('focusout', handleFocusOut);
			document.removeEventListener('keyup', refresh);
			document.removeEventListener('pointerup', refresh);
			document.removeEventListener('pointerover', handlePointerOver);
			document.documentElement.removeEventListener('pointerleave', handlePointerLeave);
		};
	}, []);

	return {
		focus: _focusOf(focused),
		iri: hovered ?? (focused ? _detailsElementOf(focused)?.getAttribute(STATUS_LINE_IRI_ATTRIBUTE) ?? undefined : undefined)
	};
}

/**
 * The element of the page that has the focus.
 * @returns The element, or `null` where the focus is on the page itself.
 */
function _activeElement(): Element | null {
	const active = document.activeElement;

	return active && active !== document.body ? active : null;
}

/**
 * Tell what kind of element has the focus.
 * @param element The element with the focus, or `null` where none has it.
 * @returns The kind, or `undefined` where it is one without hints.
 */
function _focusOf(element: Element | null): StatusLineFocus | undefined {
	if (!element || element.matches('.form-editor-scroll')) {
		return 'none';
	}

	if (element.closest('.form-menu')) {
		return 'menu';
	}

	if (element.closest('.add-property-row')) {
		return 'addProperty';
	}

	if (element.closest('.insertion-point')) {
		return 'insertionPoint';
	}

	// The controls the running head repeats take no Ctrl+↓, so only those of the header hint at it.
	if (element.matches('.document-header .header-control')) {
		return 'headerControl';
	}

	if (element.matches('.settings-section-entry')) {
		return 'sectionList';
	}

	if (element.matches('.namespace-cell')) {
		return 'namespace';
	}

	if (element.matches('.nested-card-chevron')) {
		return 'nestedCardChevron';
	}

	if (element.matches('.resource-card-chevron')) {
		return 'cardChevron';
	}

	if (element.closest('.statement-predicate')) {
		return _predicateFocusOf(element);
	}

	if (element.closest('.resource-values')) {
		return 'valueBox';
	}

	return _literalFocusOf(element);
}

/**
 * Tell what kind of literal has the focus: one whose text its datatype does not take, which is not
 * written and can be reverted, or any other.
 * @param element The element with the focus.
 * @returns The kind, or `undefined` where the element is in no literal.
 */
function _literalFocusOf(element: Element): StatusLineFocus | undefined {
	const literal = element.closest('.literal-field');

	if (!literal) {
		return undefined;
	}

	return literal.classList.contains('is-problem') ? 'unwrittenLiteral' : 'literal';
}

/**
 * Tell what kind of predicate has the focus: of a new row whose property is still to be typed, of
 * a row of inferred values only, or any other.
 * @param element The element with the focus, in the predicate of a row.
 * @returns The kind.
 */
function _predicateFocusOf(element: Element): StatusLineFocus {
	if (element.closest('.statement-line')?.classList.contains('is-draft') && (element as Element & { value?: string }).value === '') {
		return 'newRow';
	}

	return element.classList.contains('is-inferred') ? 'inferredPredicate' : 'predicate';
}

/**
 * The element whose IRI describes the element with the focus: in a value box the value at the
 * caret, elsewhere the closest element that has one, as the title bar of a card holds its chevron.
 * @param focused The element with the focus.
 * @returns The element, or `null` where none describes it.
 */
function _detailsElementOf(focused: Element): Element | null {
	const box = focused.closest('.resource-values');

	if (box) {
		return box.querySelector(`.is-at-caret[${STATUS_LINE_IRI_ATTRIBUTE}], .is-at-caret [${STATUS_LINE_IRI_ATTRIBUTE}]`);
	}

	return focused.closest(`[${STATUS_LINE_IRI_ATTRIBUTE}]`);
}
