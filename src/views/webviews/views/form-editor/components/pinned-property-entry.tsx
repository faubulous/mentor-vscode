import { KeyboardEvent, MouseEvent, useRef, useState } from 'react';
import { NamedNode } from '@rdfjs/types';
import { PinnedProperty, PredicateData, TermData } from '../form-editor-model';
import { LiteralDatatypes } from '@src/utilities/literal-datatypes';
import { getTermLabel } from '@src/services/resource/term-labels';
import { useOverflowing } from '../hooks/use-overflowing';
import { HighlightedText } from './highlighted-text';
import { getResourceTooltipAttributes } from './resource-tooltip';
import { ValuePill } from './value-pill';

/**
 * Properties of the {@link PinnedPropertyEntry} component.
 */
export interface PinnedPropertyEntryProps {
	/**
	 * The pin.
	 */
	pin: PinnedProperty;

	/**
	 * The property.
	 */
	property: PredicateData;

	/**
	 * The values shown, those of other languages left out.
	 */
	values: readonly TermData[];

	/**
	 * Whether the property describes the resource, which shows as text across the full width.
	 */
	description: boolean;

	/**
	 * The text the list is filtered by, which a description highlights.
	 */
	filterText?: string;

	/**
	 * Expand the card and go to the row of the property; absent where the item opens nothing.
	 * @param predicate The predicate of the property.
	 */
	onOpen?: (predicate: NamedNode) => void;
}

/**
 * A pinned property of a collapsed card: the predicate as a caption, marked when it is pinned for
 * oneself only, above its values. A description is cut after the lines its card allows; while it
 * is cut, or shown whole, Show more and Show less after it show it whole and cut it again, without
 * opening the card, which a click on the item, or Enter on it, does where the card can open.
 * @param props The property, its values and what opens it.
 * @returns The item, with Show more after a description that is cut.
 */
export function PinnedPropertyEntry({ pin, property, values, description, filterText, onOpen }: PinnedPropertyEntryProps): React.JSX.Element {
	const valuesRef = useRef<HTMLSpanElement>(null);
	const [whole, setWhole] = useState(false);
	const text = values.map(value => value.term.value).join(' ');
	const cut = useOverflowing(valuesRef, text) && description;
	const predicate = property.predicate.term as NamedNode;
	const label = getTermLabel(property.predicate);

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			onOpen?.(predicate);
		}
	};

	const toggleWhole = (event: MouseEvent<HTMLButtonElement>): void => {
		event.stopPropagation();
		setWhole(current => !current);
	};

	return (
		<>
			<div
				className={`pinned-property${description ? ' is-description' : ''}${whole ? ' is-whole' : ''}`}
				role={onOpen ? 'button' : undefined}
				tabIndex={onOpen ? -1 : undefined}
				aria-label={onOpen ? `${label}: open the property` : undefined}
				onClick={onOpen ? () => onOpen(predicate) : undefined}
				onKeyDown={onOpen ? handleKeyDown : undefined}
			>
				<span className="pinned-property-caption" {...getResourceTooltipAttributes(predicate)}>
					{label}
					{pin.scope === 'user' && <vscode-icon name="pin" size={11} title="Pinned for you"></vscode-icon>}
				</span>
				<span ref={valuesRef} className="pinned-property-values">
					{description ? <HighlightedText text={text} query={filterText} /> : values.map((value, index) => _valueOf(value, index))}
				</span>
			</div>
			{(cut || whole) && (
				<div className="pinned-property-more">
					<button type="button" className="add-link" aria-expanded={whole} onClick={toggleWhole} onKeyDown={event => event.stopPropagation()}>
						{whole ? 'Show less' : 'Show more'}
					</button>
				</div>
			)}
		</>
	);
}

/**
 * One value of a pinned property: a resource as a small pill, a blank node or a list as a line that
 * names it, a number monospace, any other literal as its text, each in italics where inferred.
 * @param view The value.
 * @param index The index of the value in the item.
 * @returns The value.
 */
function _valueOf(view: TermData, index: number): React.JSX.Element {
	const inferred = view.inferred ? ' is-inferred' : '';

	if (view.collection) {
		return <span key={index} className={`pinned-property-value${inferred}`}>{_textOf(view)}</span>;
	}

	if (view.nested) {
		const name = view.nested.label ?? view.nested.typeLabel ?? 'blank node';

		return <span key={index} className={`pinned-property-value is-node${inferred}`}>[ {name} · {view.nested.propertyCount} {view.nested.propertyCount === 1 ? 'property' : 'properties'} ]</span>;
	}

	if (view.term.termType === 'Literal') {
		const numeric = LiteralDatatypes.isNumeric(view.term.datatype.value);

		return <span key={index} className={`pinned-property-value${numeric ? ' is-numeric' : ''}${inferred}`}>{view.term.value}</span>;
	}

	return <ValuePill key={index} view={view} />;
}

/**
 * The text of a value as an item of a list shows it: a list as its items, a blank node by its
 * label, else its type, a literal as its text and a resource by its label.
 * @param view The value.
 * @returns The text.
 */
function _textOf(view: TermData): string {
	if (view.collection) {
		return `(${view.collection.items.map(item => _textOf(item)).join(', ')})`;
	}

	if (view.nested) {
		return view.nested.label ?? view.nested.typeLabel ?? 'blank node';
	}

	return view.term.termType === 'Literal' ? view.term.value : getTermLabel(view);
}
