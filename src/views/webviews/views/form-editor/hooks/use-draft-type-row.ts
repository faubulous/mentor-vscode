import { useEffect, useRef, useSyncExternalStore } from 'react';
import { termToString } from 'rdf-string';
import { ResourceCardDraft } from '../state/resource-card-draft-context';
import { RowValue } from '../state/row-value';
import { StatementRowEditor } from '../state/statement-row-editor';

/**
 * Drive the type row of the card of a draft resource: its field starts with the type the draft was
 * asked for, and the row is written as soon as it holds a type, picked or typed and taken with
 * Enter, which describes the resource where it goes. A type the host refused is not written again
 * until the types change.
 * @param draft The draft, where the card shows one.
 * @param editor The editor of the type row.
 */
export function useDraftTypeRow(draft: ResourceCardDraft | undefined, editor: StatementRowEditor | undefined): void {
	const subscribe = (listener: () => void): (() => void) => editor?.subscribe(listener) ?? (() => undefined);
	const state = useSyncExternalStore(subscribe, () => editor?.state);
	const confirmed = useRef<string>('');
	const typeText = draft?.typeText;
	const types = state?.draft.values.map(_keyOf).join(' ') ?? '';

	// The field starts with the type the draft was asked for.
	useEffect(() => {
		if (typeText && editor) {
			editor.inputPending(typeText);
		}
		// Only for the row the draft starts with.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [editor]);

	useEffect(() => {
		if (draft && editor && types !== '' && types !== confirmed.current) {
			confirmed.current = types;
			editor.confirm();
		}
	}, [draft, editor, types]);
}

/**
 * The key of a value of the type row, which tells the types apart.
 * @param value The value.
 * @returns The key.
 */
function _keyOf(value: RowValue): string {
	return termToString(value.kind === 'written' ? value.view.term : value.term);
}
