import { useMemo } from 'react';
import { ResourceCardHeaderData } from '../form-editor-model';
import { MenuItemData } from '../components/menu';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { ContextMenuTarget } from '../state/context-menu-target';
import { useFormEditorContext, useKeyLabels } from '../state/form-editor-context';

/**
 * The actions on the resource describing the document, which its right-click menu and the ⋮ menu
 * of the form offer: revealing it in the text editor and copying its IRI.
 * @param documentResource The resource describing the document, when there is one.
 * @returns The groups of the menu, empty where the document has no such resource.
 */
export function useDocumentMenuGroups(documentResource: ResourceCardHeaderData | undefined): MenuItemData[][] {
	const keyLabels = useKeyLabels();
	const { onRevealInTextEditor } = useFormEditorContext();
	const subject = documentResource?.subject;
	const position = documentResource?.position;

	return useMemo(() => {
		const target: ContextMenuTarget = {
			kind: 'header',
			actions: {
				revealInEditor: position && onRevealInTextEditor ? () => onRevealInTextEditor(position) : undefined,
				copyIri: subject?.termType === 'NamedNode' ? () => void navigator.clipboard.writeText(subject.value) : undefined
			}
		};

		return getContextMenuGroups(target, keyLabels);
	}, [position, subject, onRevealInTextEditor, keyLabels]);
}
