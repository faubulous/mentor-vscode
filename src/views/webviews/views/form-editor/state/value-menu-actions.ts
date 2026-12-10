import { TermData } from '../form-editor-model';
import { ContextMenuActions } from './context-menu-target';

/**
 * What the menu of a value reaches beyond its box with.
 */
export interface ValueMenuTools {
	/**
	 * The version of the document the anchors of the values are of.
	 */
	version: number;

	/**
	 * Shows an offset of the document in a text editor.
	 */
	onRevealOffset?: (version: number, offset?: number) => void;

	/**
	 * Goes to the definition of a resource: its card, or where the workspace defines it.
	 * @param iri The IRI of the resource.
	 */
	onGoToDefinition?: (iri: string) => void;
}

/**
 * The commands of the menu of a value that reach beyond its box: Reveal in Editor where the
 * document writes it, and Go to Definition and Copy IRI of a resource.
 * @param view The value.
 * @param tools What the commands reach beyond the box with.
 * @returns The commands; none that cannot be taken.
 */
export function getValueMenuActions(view: TermData | undefined, tools: ValueMenuTools): Pick<ContextMenuActions, 'revealInEditor' | 'goToDefinition' | 'copyIri'> {
	const { version, onRevealOffset, onGoToDefinition } = tools;
	const anchor = view?.anchor;
	const term = view?.term;

	if (term?.termType !== 'NamedNode') {
		return { revealInEditor: anchor !== undefined && onRevealOffset ? () => onRevealOffset(version, anchor) : undefined };
	}

	return {
		revealInEditor: anchor !== undefined && onRevealOffset ? () => onRevealOffset(version, anchor) : undefined,
		goToDefinition: onGoToDefinition ? () => onGoToDefinition(term.value) : undefined,
		copyIri: () => void navigator.clipboard.writeText(term.value)
	};
}
