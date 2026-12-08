import { $prose } from '@milkdown/kit/utils';
import { TooltipProvider } from '@milkdown/kit/plugin/tooltip';
import { Plugin } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet, EditorView } from '@milkdown/kit/prose/view';

/**
 * Show a text in an empty editor, which goes as the first character is typed: the empty paragraph
 * the editor holds carries it, and the stylesheet draws it.
 * @param text The text.
 * @returns The plugin.
 */
export function markdownPlaceholder(text: string) {
	return $prose(() => new Plugin({
		props: {
			decorations: state => {
				const doc = state.doc;
				const first = doc.firstChild;

				if (doc.childCount !== 1 || !first?.isTextblock || first.content.size > 0) {
					return DecorationSet.empty;
				}

				return DecorationSet.create(doc, [Decoration.node(0, first.nodeSize, { class: 'is-placeholder', 'data-placeholder': text })]);
			}
		}
	}));
}

/**
 * Paste the plain text of the clipboard, as typed text is taken, and none of the formatting another
 * application put there; its lines start paragraphs.
 * @returns The plugin.
 */
export function plainTextPaste() {
	return $prose(() => {
		let pasting = false;

		return new Plugin({
			props: {
				handlePaste: (view: EditorView, event: ClipboardEvent) => {
					const text = event.clipboardData?.getData('text/plain');

					// The paste of the text comes back here, and goes on to the editor then.
					if (pasting || text === undefined) {
						return false;
					}

					pasting = true;

					try {
						view.pasteText(text, event);
					} finally {
						pasting = false;
					}

					return true;
				}
			}
		});
	});
}

/**
 * What the toolbar over the selected text of an editor is drawn and told with.
 */
export interface SelectionToolbarSetup {
	/**
	 * The element of the toolbar, which the plugin shows over the selection and hides by its
	 * `data-show` attribute.
	 */
	content: HTMLElement;

	/**
	 * The element the toolbar is put into, beside the text.
	 */
	root: HTMLElement;

	/**
	 * Called whenever the text or the selection changes, so the toolbar shows the formatting of
	 * the selection.
	 */
	onUpdate: () => void;

	/**
	 * Called as the toolbar hides.
	 */
	onHide: () => void;
}

/**
 * Show a toolbar over the selected text while the editor or the toolbar has the focus, and hide
 * it while nothing is selected. It stands fixed on the page, so that the boxes of the cards around
 * the text do not cut it off, and follows the text as the page scrolls.
 * @param setup The toolbar and what it is told.
 * @returns The plugin.
 */
export function selectionToolbar(setup: SelectionToolbarSetup) {
	return $prose(() => new Plugin({
		view: () => {
			const provider = new TooltipProvider({
				content: setup.content,
				root: setup.root,
				debounce: 0,
				offset: 6,
				floatingUIOptions: { strategy: 'fixed' }
			});

			provider.onHide = setup.onHide;

			return {
				update: (view, previous) => {
					provider.update(view, previous);
					setup.onUpdate();
				},
				destroy: () => provider.destroy()
			};
		}
	}));
}
