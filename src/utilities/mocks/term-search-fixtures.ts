import { BlankNode, NamedNode } from '@rdfjs/types';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { PlaceholderRowData, PredicateRangeData, ResourceOptionData, TermSearchStatement, TermSearchTargetType } from '@src/views/webviews/views/form-editor/form-editor-model';
import { ITermSearchService } from '@src/views/webviews/views/form-editor/services/term-search-service.interface';
import { rankTermOptions } from '@src/utilities/term-ranking';

/**
 * A term search over fixed terms, which records the texts searched and the statements told.
 */
export interface TermSearchStub extends ITermSearchService {
	/**
	 * The texts searched, in order.
	 */
	searched: string[];

	/**
	 * The statements the searches were told, in order, `undefined` where a search told none.
	 */
	searchStatements: (TermSearchStatement | undefined)[];

	/**
	 * The statements the requests for languages were told, in order.
	 */
	languageStatements: (TermSearchStatement | undefined)[];

	/**
	 * The resources the placeholder rows were asked for, in order.
	 */
	placeholderSubjects: (NamedNode | BlankNode)[];
}

/**
 * Make the option of a term of the document.
 * @param iri The IRI of the term.
 * @param label The label of the term.
 * @param overrides Other fields of the option.
 * @returns The option.
 */
export function createTermOption(iri: string, label: string, overrides: Partial<ResourceOptionData> = {}): ResourceOptionData {
	return { subject: RdfDataFactory.namedNode(iri), label, source: 'document', ...overrides };
}

/**
 * Make a term search that answers with the given terms of each type that match the text, ranked
 * and narrowed to the relevant ones as the host does by the relevance the terms are given, with the
 * given languages of the workspace, the given ranges of predicates and the given placeholder rows.
 * @param terms The terms of each type.
 * @param languages The languages of the workspace, the most used first.
 * @param ranges What values each predicate takes, by its IRI.
 * @param placeholderRows The placeholder rows of the cards of resources, by the value of the resource.
 * @returns The search.
 */
export function createTermSearchStub(terms: Partial<Record<TermSearchTargetType, readonly ResourceOptionData[]>>, languages: readonly string[] = [], ranges: Readonly<Record<string, PredicateRangeData>> = {}, placeholderRows: Readonly<Record<string, readonly PlaceholderRowData[]>> = {}): TermSearchStub {
	const searched: string[] = [];
	const searchStatements: (TermSearchStatement | undefined)[] = [];
	const languageStatements: (TermSearchStatement | undefined)[] = [];
	const placeholderSubjects: (NamedNode | BlankNode)[] = [];

	return {
		searched,
		searchStatements,
		languageStatements,
		placeholderSubjects,
		search: async (targetType, text, limit, statement) => {
			searched.push(text);
			searchStatements.push(statement);

			return rankTermOptions(terms[targetType] ?? [], text, targetType).slice(0, limit);
		},
		getWorkspaceLanguages: async statement => {
			languageStatements.push(statement);

			return [...languages];
		},
		getPredicateRange: async (_subject, predicate) => ranges[predicate],
		getPlaceholderRows: async subject => {
			placeholderSubjects.push(subject);

			return [...placeholderRows[subject.value] ?? []];
		}
	};
}
