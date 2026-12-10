import { KeyboardEvent, ReactNode, useRef } from 'react';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { FORM_EDITOR_VIEWS, FormEditorView } from '../state/form-editor-view';
import { focusDocumentHeaderEnd } from './document-header-focus';

/**
 * The names of the tabs, by the view they show.
 */
const VIEW_LABELS: Readonly<Record<FormEditorView, string>> = {
	content: 'Content',
	namespaces: 'Namespaces'
};

/**
 * Properties of the {@link ViewTabs} component.
 */
export interface ViewTabsProps {
	/**
	 * The view the selected tab shows.
	 */
	view: FormEditorView;

	/**
	 * Selects the tab of a view.
	 * @param view The view.
	 */
	onChange: (view: FormEditorView) => void;

	/**
	 * Puts the focus into the view the selected tab shows, as Ctrl+↓ does from a tab.
	 * @returns Whether the focus went there; where it did not, the command goes on to the list of
	 * the content, which takes it from the header.
	 */
	onEnterView: () => boolean;

	/**
	 * The identifier of the panel the tabs show their view in.
	 */
	panelId: string;

	/**
	 * What stands at the end of the strip, as the switch of the density of the content.
	 */
	end?: ReactNode;
}

/**
 * The identifier of the tab of a view, which names the panel it shows.
 * @param view The view.
 * @returns The identifier.
 */
export function getViewTabId(view: FormEditorView): string {
	return `form-editor-tab-${view}`;
}

/**
 * The tabs that end the header of the form, on its bottom rule: Content, which shows the resources
 * of the document, and Namespaces, which shows the prefixes it declares. The strip is one Tab stop,
 * the selected tab; ← and → select the other tab at once, Home and End the first and the last.
 * Ctrl+↓ goes into the view, Ctrl+↑ back to the card of the header. What the strip holds at its
 * end, the density switch, follows the tabs.
 * @param props The selected view, what selects a view and what stands at the end.
 * @returns The tabs.
 */
export function ViewTabs({ view, onChange, onEnterView, panelId, end }: ViewTabsProps): React.JSX.Element {
	const stripRef = useRef<HTMLDivElement>(null);

	const select = (next: FormEditorView): void => {
		onChange(next);
		stripRef.current?.querySelector<HTMLElement>(`#${getViewTabId(next)}`)?.focus();
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		const next = _viewForKey(event, view);

		if (next) {
			event.preventDefault();
			event.stopPropagation();
			select(next);
		}
	};

	useFormEditorCommand(stripRef, command => {
		if (command === 'focusNextRow') {
			return onEnterView();
		}

		if (command === 'focusPreviousRow') {
			focusDocumentHeaderEnd(stripRef.current?.closest('.document-header'));

			return true;
		}

		return false;
	});

	return (
		<div ref={stripRef} className="view-tabs">
			<div className="view-tab-list" role="tablist" aria-label="Views" onKeyDown={handleKeyDown}>
				{FORM_EDITOR_VIEWS.map(candidate => (
					<button
						key={candidate}
						id={getViewTabId(candidate)}
						type="button"
						className="view-tab"
						role="tab"
						aria-selected={candidate === view}
						aria-controls={panelId}
						tabIndex={candidate === view ? 0 : -1}
						onClick={() => select(candidate)}
					>
						{VIEW_LABELS[candidate]}
					</button>
				))}
			</div>
			{end && <span className="view-tabs-end">{end}</span>}
		</div>
	);
}

/**
 * The view a key on a tab selects: the other tab by ← and →, the first by Home and the last by End.
 * @param event The key event.
 * @param view The view selected.
 * @returns The view, or `undefined` for a key that selects none.
 */
function _viewForKey(event: KeyboardEvent, view: FormEditorView): FormEditorView | undefined {
	if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
		return undefined;
	}

	const index = FORM_EDITOR_VIEWS.indexOf(view);
	const last = FORM_EDITOR_VIEWS.length - 1;

	switch (event.key) {
		case 'ArrowLeft':
			return FORM_EDITOR_VIEWS[(index + last) % FORM_EDITOR_VIEWS.length];
		case 'ArrowRight':
			return FORM_EDITOR_VIEWS[(index + 1) % FORM_EDITOR_VIEWS.length];
		case 'Home':
			return FORM_EDITOR_VIEWS[0];
		case 'End':
			return FORM_EDITOR_VIEWS[last];
		default:
			return undefined;
	}
}
