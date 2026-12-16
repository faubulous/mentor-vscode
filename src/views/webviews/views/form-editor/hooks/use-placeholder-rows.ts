import { BlankNode, NamedNode } from '@rdfjs/types';
import { useEffect, useRef, useState } from 'react';
import { termToString } from 'rdf-string';
import { PlaceholderRowData } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';

/**
 * The placeholder rows the host told for a resource.
 */
interface AnsweredRows {
	/**
	 * The key of the resource asked for.
	 */
	subjectKey: string;

	/**
	 * The rows.
	 */
	rows: readonly PlaceholderRowData[];
}

/**
 * The placeholder rows of the card of a resource the form created: asked of the host once the card
 * offers them, and again whenever the document changes, as the types of the resource and the
 * properties it has do. The rows told last stay while the host answers anew.
 * @param subject The resource.
 * @param version The document version the card shows.
 * @param offered Whether the card offers placeholder rows.
 * @returns The rows, or `undefined` where the card offers none or the host has not answered.
 */
export function usePlaceholderRows(subject: NamedNode | BlankNode, version: number, offered: boolean): readonly PlaceholderRowData[] | undefined {
	const { termSearch } = useFormEditorContext();
	const [answered, setAnswered] = useState<AnsweredRows>();
	// The resource is told by its key, so a term made anew for the same resource asks nothing again.
	const subjectKey = termToString(subject);
	const subjectRef = useRef(subject);

	subjectRef.current = subject;

	useEffect(() => {
		if (!offered || !termSearch) {
			return undefined;
		}

		let current = true;

		void termSearch.getPlaceholderRows(subjectRef.current).then(rows => {
			if (current) {
				setAnswered({ subjectKey, rows });
			}
		});

		return () => {
			current = false;
		};
	}, [offered, termSearch, subjectKey, version]);

	return offered && answered?.subjectKey === subjectKey ? answered.rows : undefined;
}
