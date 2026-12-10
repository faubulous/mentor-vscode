import { TermData } from '../form-editor-model';
import { ContextMenuActions } from '../state/context-menu-target';
import { useFormEditorContext } from '../state/form-editor-context';
import { getValueMenuActions } from '../state/value-menu-actions';

/**
 * The commands of the menu of a value that read it: Reveal in Editor, where the document writes
 * it, and Copy, which puts it on the clipboard as it is written, or an inferred term as the
 * document would write it.
 * @param view The value.
 * @param version The version of the document the anchor of the value is of.
 * @returns The commands; none that cannot be taken.
 */
export function useValueReadingCommands(view: TermData, version: number): Pick<ContextMenuActions, 'revealInEditor' | 'copy'> {
	const { clipboard, onRevealOffset } = useFormEditorContext();
	const anchor = view.anchor;

	if (anchor !== undefined) {
		return {
			revealInEditor: getValueMenuActions(view, { version, onRevealOffset }).revealInEditor,
			copy: clipboard ? () => clipboard.copy([{ kind: 'copy', anchor }], version) : undefined
		};
	}

	const term = view.term;

	return { copy: clipboard && term.termType !== 'BlankNode' ? () => clipboard.copy([{ kind: 'term', term }], version) : undefined };
}
