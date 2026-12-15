import { useEffect, useRef, useState } from 'react';
import { termToString } from 'rdf-string';
import { TermSearchStatement } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';

/**
 * No languages, while the host has not answered or where the form editor offers no search.
 */
const NO_LANGUAGES: readonly string[] = [];

/**
 * The languages the workspace tags its literals with, asked of the host once the picker that
 * offers them is first in use, so they are read only where they are offered, and asked again for
 * another statement.
 * @param active Whether the picker is in use.
 * @param statement The statement of the literal, whose predicate ranks the languages the schema
 * allows and the document uses with it first.
 * @returns The language tags, the most likely first; none until the host answers.
 */
export function useWorkspaceLanguages(active: boolean, statement?: TermSearchStatement): readonly string[] {
	const { termSearch } = useFormEditorContext();
	const [languages, setLanguages] = useState<readonly string[]>(NO_LANGUAGES);
	const [asked, setAsked] = useState(false);
	// The statement is told by its key, so one made anew for the same statement asks nothing again.
	const statementKey = statement?.subject ? `${termToString(statement.subject)} ${statement.predicate ?? ''}` : undefined;
	const statementRef = useRef(statement);

	statementRef.current = statement;

	if (active && !asked) {
		setAsked(true);
	}

	useEffect(() => {
		if (!asked) {
			return undefined;
		}

		let current = true;

		void termSearch?.getWorkspaceLanguages(statementRef.current).then(answer => {
			if (current) {
				setLanguages(answer);
			}
		});

		return () => {
			current = false;
		};
	}, [termSearch, asked, statementKey]);

	return languages;
}
