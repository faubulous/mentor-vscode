import { useMemo, useRef } from 'react';
import { getPrefixedName } from '@src/utilities/prefixed-name';
import { useFittingCount } from '../hooks/use-fitting-count';
import { useStatusLineSubject } from '../hooks/use-status-line-subject';
import { useFormEditorContext, useKeyLabels } from '../state/form-editor-context';
import { StatusLineHint } from '../state/status-line-hint';
import { getStatusLineHints } from '../state/status-line-hints';
import { KeyLabel } from './key-label';

/**
 * The status line at the bottom of the form, pinned while the form scrolls. On the left it shows
 * the prefixed name and the IRI of the predicate, resource value or card under the pointer or,
 * with none there, of the element with the focus; on the right the keys that apply to the element
 * with the focus. The details are shown whole before any hint, the IRI cut at its end only where
 * the details alone do not fit; the hints take the room that is left, as many whole ones as fit,
 * most important first.
 * @returns The status line.
 */
export function StatusLine(): React.JSX.Element {
	const { namespaces } = useFormEditorContext();
	const { focus, iri } = useStatusLineSubject();
	const prefixes = useMemo(() => Object.fromEntries(namespaces.map(namespace => [namespace.prefix, namespace.iri])), [namespaces]);
	const prefixedName = iri ? getPrefixedName(prefixes, iri) : undefined;
	const hints = getStatusLineHints(focus, useKeyLabels());
	const hintsRef = useRef<HTMLDivElement>(null);
	const fitting = useFittingCount(hintsRef, `${iri ?? ''} ${focus ?? ''}`);

	return (
		<div className="status-line" role="status" aria-live="off">
			{iri && (
				<div className="status-line-details">
					{prefixedName && <span className="status-line-name">{prefixedName}</span>}
					<span className="status-line-iri">{iri}</span>
				</div>
			)}
			<div ref={hintsRef} className="status-line-hints">
				{hints.map((hint, index) => _hintOf(hint, index >= fitting))}
			</div>
		</div>
	);
}

/**
 * Render a key hint: its key, in monospace but for its symbols, and the word after it, dimmer.
 * @param hint The hint.
 * @param dropped Whether the hint does not fit and is hidden.
 * @returns The hint.
 */
function _hintOf(hint: StatusLineHint, dropped: boolean): React.JSX.Element {
	return (
		<span key={`${hint.keys ?? ''} ${hint.text}`} className={`status-line-hint${dropped ? ' is-dropped' : ''}`} aria-hidden={dropped || undefined}>
			{hint.keys && <KeyLabel className="status-line-key" keys={hint.keys} />}
			<span className="status-line-word">{hint.text}</span>
		</span>
	);
}
