import { RDF, RDFS, Store, XSD, _XSD } from '@faubulous/mentor-rdf';
import { Quad_Object, Quad_Subject } from '@rdfjs/types';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { DocumentUsageService } from './document-usage-service';
import { PlaceholderRowData } from './placeholder-row-data';
import { PropertyExpectation } from './property-expectation';
import { PropertySchemaService } from './property-schema-service';
import { TermRelevanceService } from './term-relevance-service';
import { EMPTY_VALUE_EXPECTATION, isEmptyValueExpectation, ValueExpectation } from './value-expectation';

/**
 * The most placeholder rows a card of a new resource offers.
 */
export const MAX_PLACEHOLDER_ROWS = 6;

/**
 * The share of the other resources of the same types above which a predicate they have is offered
 * as a placeholder row.
 */
const COMMON_SHARE = 0.5;

/**
 * The most choices a hint names before it ends with an ellipsis.
 */
const MAX_HINT_CHOICES = 3;

/**
 * The datatypes of text, which a hint calls so, `rdfs:Literal` included, as any text is one.
 */
const TEXT_DATATYPES: ReadonlySet<string> = new Set([XSD.string, RDF.langString, RDFS.Literal]);

/**
 * Tells which properties the card of a new resource offers as placeholder rows: those the schema
 * of its types requires or expects from a shape or a restriction, required first and then in the
 * order of their groups and `sh:order`; then those more than half of the other resources of the
 * document of the same types have, the most common first. Predicates the resource has are left
 * out, as is its type, which a row of its own shows. Each row names what its value is expected to
 * be, from the schema, else from the ranges of the predicate, else from how the document uses it.
 */
export class PropertySuggestionService {
	/**
	 * Create a service.
	 * @param _store The store.
	 * @param _schema The schema of the resources of the store.
	 * @param _relevance Tells how common predicates are among resources of the same types.
	 * @param _usage How the documents use their terms.
	 */
	constructor(private readonly _store: Store, private readonly _schema: PropertySchemaService, private readonly _relevance: TermRelevanceService, private readonly _usage: DocumentUsageService) { }

	/**
	 * Get the placeholder rows of the card of a resource.
	 * @param subject The resource.
	 * @param subjectTypes The types of the resource, asserted and inferred.
	 * @param context The document the resource is described in.
	 * @returns The rows, at most {@link MAX_PLACEHOLDER_ROWS}; none for a resource without a type.
	 */
	getPlaceholderRows(subject: Quad_Subject, subjectTypes: readonly string[], context: IDocumentContext): PlaceholderRowData[] {
		if (subjectTypes.length === 0) {
			return [];
		}

		const present = this._getPredicates(subject, context);
		const offered = (predicate: string): boolean => predicate !== RDF.type && !present.has(predicate);
		const expectations = _sortExpectations(this._schema.getSchema(subjectTypes).getExpectations().filter(expectation => offered(expectation.predicate) && _isOffered(expectation)));
		const expected = new Set(expectations.map(expectation => expectation.predicate));
		const common = Array.from(this._relevance.getPredicateShares(subject, subjectTypes, context))
			.filter(([predicate, share]) => share > COMMON_SHARE && offered(predicate) && !expected.has(predicate))
			.sort((first, second) => second[1] - first[1])
			.map(([predicate]) => predicate);

		const rows = [
			...expectations.map(expectation => this._getRow(expectation.predicate, expectation, context)),
			...common.map(predicate => this._getRow(predicate, undefined, context))
		];

		return rows.slice(0, MAX_PLACEHOLDER_ROWS);
	}

	/**
	 * Get the placeholder row of a predicate.
	 * @param predicate The IRI of the predicate.
	 * @param expectation What the schema expects of the predicate, if it names it.
	 * @param context The document, which gives the terms their labels.
	 * @returns The row.
	 */
	private _getRow(predicate: string, expectation: PropertyExpectation | undefined, context: IDocumentContext): PlaceholderRowData {
		const values = this._getValueExpectation(predicate, expectation, context);
		const hint = _getHint(values, iri => context.getResourceLabel(iri).value);
		const language = values.languages[0] ?? this._getUsedLanguage(predicate, values, context);
		const row: PlaceholderRowData = { predicate, label: context.getResourceLabel(predicate).value, required: (expectation?.minCount ?? 0) > 0 };

		if (hint) {
			row.hint = hint;
		}

		if (values.kind) {
			row.valueType = values.kind;
		}

		if (values.datatypes.length === 1 && !TEXT_DATATYPES.has(values.datatypes[0])) {
			row.datatype = values.datatypes[0];
		}

		if (language) {
			row.language = language;
		}

		if (expectation?.values.languages.length) {
			row.languageIn = [...expectation.values.languages];
		}

		return row;
	}

	/**
	 * Get what the value of a predicate is expected to be: what the schema says, else what its
	 * ranges say, else the value type and the datatype the document uses most with it.
	 * @param predicate The IRI of the predicate.
	 * @param expectation What the schema expects of the predicate, if it names it.
	 * @param context The document.
	 * @returns The expectation.
	 */
	private _getValueExpectation(predicate: string, expectation: PropertyExpectation | undefined, context: IDocumentContext): ValueExpectation {
		const values = expectation?.values ?? this._schema.getRangeExpectation(predicate);

		return isEmptyValueExpectation(values) ? this._getUsedValueExpectation(predicate, context) : values;
	}

	/**
	 * Get what the document writes as the values of a predicate: literals where it writes more
	 * literals than typed resources, with the datatype it uses most; else resources of the type it
	 * uses most.
	 * @param predicate The IRI of the predicate.
	 * @param context The document.
	 * @returns The expectation; an empty one where the document writes no such value.
	 */
	private _getUsedValueExpectation(predicate: string, context: IDocumentContext): ValueExpectation {
		const usage = this._usage.getStatistics(context);
		const datatype = _getMostCounted(usage.getDatatypeCounts(predicate));
		const valueType = _getMostCounted(usage.getValueTypeCounts(predicate));

		if (datatype && (!valueType || datatype.count >= valueType.count)) {
			return { ...EMPTY_VALUE_EXPECTATION, kind: 'literal', datatypes: [datatype.key] };
		}

		return valueType ? { ...EMPTY_VALUE_EXPECTATION, kind: 'resource', classes: [valueType.key] } : EMPTY_VALUE_EXPECTATION;
	}

	/**
	 * Get the language the document uses most with the text of a predicate, where its value may be
	 * text: neither a resource nor a literal of a datatype other than text.
	 * @param predicate The IRI of the predicate.
	 * @param values What the value is expected to be.
	 * @param context The document.
	 * @returns The language tag, or `undefined` where the value is no text or the document tags none.
	 */
	private _getUsedLanguage(predicate: string, values: ValueExpectation, context: IDocumentContext): string | undefined {
		if (values.kind === 'resource' || values.datatypes.some(datatype => !TEXT_DATATYPES.has(datatype))) {
			return undefined;
		}

		return _getMostCounted(this._usage.getStatistics(context).getLanguageCounts(predicate))?.key;
	}

	/**
	 * Get the predicates a resource has in the statements of a document.
	 * @param subject The resource.
	 * @param context The document.
	 * @returns The IRIs of the predicates.
	 */
	private _getPredicates(subject: Quad_Subject, context: IDocumentContext): Set<string> {
		const predicates = new Set<string>();

		for (const quad of this._store.matchAll(context.graphs, subject, null, null, false)) {
			predicates.add(quad.predicate.value);
		}

		return predicates;
	}
}

/**
 * Indicate whether a predicate the schema expects is offered as a placeholder row: a shape or a
 * restriction names it, as a domain alone does for every predicate of a vocabulary, and it allows
 * a value.
 * @param expectation What the schema expects of the predicate.
 * @returns `true` where it is offered.
 */
function _isOffered(expectation: PropertyExpectation): boolean {
	return expectation.sources.some(source => source !== 'domain') && expectation.maxCount !== 0;
}

/**
 * Sort the predicates the schema expects: the required ones first, then by their groups in the
 * order the schema names them, then by `sh:order`; the order of the schema otherwise.
 * @param expectations The expectations, in the order of the schema.
 * @returns The expectations, sorted.
 */
function _sortExpectations(expectations: readonly PropertyExpectation[]): PropertyExpectation[] {
	const groups = Array.from(new Set(expectations.map(expectation => expectation.group)));
	const rankOf = (expectation: PropertyExpectation): number[] => [
		(expectation.minCount ?? 0) > 0 ? 0 : 1,
		groups.indexOf(expectation.group),
		expectation.order ?? Number.POSITIVE_INFINITY
	];

	return [...expectations].sort((first, second) => _compareRanks(rankOf(first), rankOf(second)));
}

/**
 * Compare two ranks key by key.
 * @param first The first rank.
 * @param second The second rank.
 * @returns A negative number where the first goes first, a positive one where the second does.
 */
function _compareRanks(first: readonly number[], second: readonly number[]): number {
	for (let index = 0; index < first.length; index++) {
		if (first[index] !== second[index]) {
			return first[index] < second[index] ? -1 : 1;
		}
	}

	return 0;
}

/**
 * Get the hint of what a value is expected to be: the values to choose from, else the expected
 * classes, else the datatypes, as `Text` for any text; the language a row shows by its tag.
 * @param values The expectation.
 * @param labelOf Gives a term its label.
 * @returns The hint, or `undefined` where the expectation names nothing.
 */
function _getHint(values: ValueExpectation, labelOf: (iri: string) => string): string | undefined {
	if (values.members.length > 0) {
		return _joinChoices(values.members.map(member => _getMemberLabel(member, labelOf)), ', ');
	}

	if (values.classes.length > 0) {
		return _joinChoices(values.classes.map(labelOf), ' or ');
	}

	// A literal of no datatype, or one of a language, is text.
	const datatypes = values.datatypes.length > 0 || (values.kind !== 'literal' && values.languages.length === 0) ? values.datatypes : [RDF.langString];

	if (datatypes.length === 0) {
		return undefined;
	}

	return _joinChoices(Array.from(new Set(datatypes.map(datatype => _getDatatypeName(datatype, labelOf)))), ' or ');
}

/**
 * Join the first few of some choices, ending with an ellipsis where there are more.
 * @param choices The choices.
 * @param separator What separates them.
 * @returns The text.
 */
function _joinChoices(choices: readonly string[], separator: string): string {
	const shown = choices.slice(0, MAX_HINT_CHOICES).join(separator);

	return choices.length > MAX_HINT_CHOICES ? `${shown}${separator}…` : shown;
}

/**
 * Get the label of a value to choose from: a literal as it is written, a resource by its label.
 * @param member The value.
 * @param labelOf Gives a resource its label.
 * @returns The label.
 */
function _getMemberLabel(member: Quad_Object, labelOf: (iri: string) => string): string {
	return member.termType === 'NamedNode' ? labelOf(member.value) : member.value;
}

/**
 * Get the name of a datatype in a hint: `Text` for strings, the local name of an XSD datatype, as
 * `date`, and the label of any other.
 * @param datatype The IRI of the datatype.
 * @param labelOf Gives a datatype its label.
 * @returns The name.
 */
function _getDatatypeName(datatype: string, labelOf: (iri: string) => string): string {
	if (TEXT_DATATYPES.has(datatype)) {
		return 'Text';
	}

	return datatype.startsWith(_XSD) ? datatype.slice(_XSD.length) : labelOf(datatype);
}

/**
 * Get the most counted key of some counts; the first met wins a tie.
 * @param counts The counts by key.
 * @returns The key with its count, or `undefined` where nothing is counted.
 */
function _getMostCounted(counts: ReadonlyMap<string, number>): { key: string; count: number } | undefined {
	let most: { key: string; count: number } | undefined;

	for (const [key, count] of counts) {
		if (!most || count > most.count) {
			most = { key, count };
		}
	}

	return most;
}
