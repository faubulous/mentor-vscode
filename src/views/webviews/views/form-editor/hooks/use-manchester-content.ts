import { RefObject, useLayoutEffect } from 'react';
import { EditableSelection, renderManchesterContent, setEditableSelection } from '../components/manchester-editable';
import { ManchesterPiece } from '../state/manchester-expressions';

/**
 * Show the parts of a Manchester text in the element of its field whenever they change, and keep
 * the selection where it stood in the text while the field has the focus. The element is not
 * rendered anew while its parts stay the same, so a selection being made is not undone.
 * @param rootRef The element of the field.
 * @param text The text.
 * @param pieces The parts of the text.
 * @param selectionRef The selection in the text, which is put back after the element is rendered.
 */
export function useManchesterContent(rootRef: RefObject<HTMLElement | null>, text: string, pieces: readonly ManchesterPiece[], selectionRef: RefObject<EditableSelection>): void {
	const signature = JSON.stringify([text, pieces.map(_signatureOf)]);

	useLayoutEffect(() => {
		const root = rootRef.current;

		if (!root) {
			return;
		}

		renderManchesterContent(root, text, pieces);

		if (root.ownerDocument.activeElement === root) {
			setEditableSelection(root, selectionRef.current);
		}
		// The parts are told by their signature, which changes whenever what is shown does.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [signature]);
}

/**
 * What tells a part of a text from another as it is shown.
 * @param piece The part.
 * @returns The values that tell it.
 */
function _signatureOf(piece: ManchesterPiece): unknown[] {
	return piece.kind === 'pill'
		? ['pill', piece.start, piece.end, piece.token.iri, piece.token.label, piece.token.iconName, piece.problem]
		: ['text', piece.segment.start, piece.segment.text, piece.segment.kind, piece.segment.problem];
}
