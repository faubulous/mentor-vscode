import { RDFS, Uri, VocabularyRepository, rdf } from '@faubulous/mentor-rdf';
import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { TermSerializer } from '@faubulous/mentor-rdf-serializers';
import { ITokenizedDocumentContext } from '@src/services/document/document-context.interface';
import { IPrefixLookupService } from '@src/services/document/prefix-lookup-service.interface';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getPrefixedName, isPlainLocalName, isValidPrefix } from '@src/utilities/prefixed-name';
import { getCommonNamespace, getNamespace } from '@src/utilities/uri';
import { ResourceOptionData, TermRelevanceData, TermSearch, TermSearchStatement, TermSearchTargetType, TermSource } from './term-search';
import { TermRelevanceService } from './term-relevance-service';
import { DocumentUsageService } from './document-usage-service';
import { PropertySchemaService } from './property-schema-service';
import { TermRankingKeys, focusTerms, getRankingKeys, rankTerms } from '@src/utilities/term-ranking';
import { StoreIconResolver } from './store-icon-resolver';

/**
 * The terms of the store by type, read at one version of it.
 */
interface TermIndex {
	/**
	 * The version of the store the terms were read at.
	 */
	version: number;

	/**
	 * The IRIs of the terms of each type.
	 */
	terms: Record<TermSearchTargetType, readonly string[]>;

	/**
	 * The IRIs of the terms of all types, collected once they are asked for.
	 */
	all?: ReadonlySet<string>;
}

/**
 * A term as a document sees it: its label, its prefixed name, the prefix it would declare and
 * where it comes from.
 */
interface TermEntry extends TermRankingKeys {
	/**
	 * Where the term comes from.
	 */
	source: TermSource;

	/**
	 * The prefix the document would declare to write the term by its prefixed name.
	 */
	missingPrefix?: ResourceOptionData['missingPrefix'];
}

/**
 * The terms of the store as one document sees them, read at one version of the store and by the
 * prefixes the document declared then: those the document describes, those it uses by type, and
 * the entries of the terms searched so far.
 */
interface DocumentTerms {
	/**
	 * The version of the store the terms were read at.
	 */
	version: number;

	/**
	 * The document the terms were read for.
	 */
	context: ITokenizedDocumentContext;

	/**
	 * The prefixes the document declared, which the prefixed names were read by.
	 */
	namespacesKey: string;

	/**
	 * Whether the syntax of the document writes prefixed names, and so can declare a prefix: Turtle,
	 * TriG, N3 and SPARQL do, N-Triples and N-Quads do not.
	 */
	writesPrefixedNames: boolean;

	/**
	 * The IRIs the document describes or uses as predicates.
	 */
	described: ReadonlySet<string>;

	/**
	 * The IRIs the document uses as terms of each type, which a search of the type offers though
	 * the store may not say they are: its predicates, the classes it types resources with, and the
	 * resources it describes or types.
	 */
	uses: Partial<Record<TermSearchTargetType, readonly string[]>>;

	/**
	 * The namespace of the document's own terms: that of its empty prefix, else the one most of the
	 * resources it describes are named in, as new resources are; none for a document without either.
	 */
	ownNamespace?: string;

	/**
	 * The entry of each term searched so far.
	 */
	entries: Map<string, TermEntry>;

	/**
	 * The prefix proposed for each namespace looked up so far, `undefined` where none is.
	 */
	proposals: Map<string, ResourceOptionData['missingPrefix']>;
}

/**
 * Answers the searches of the pickers of the form editor and the completion of the text editor
 * from the store: the predicates, classes, resources and datatypes of the document, of the
 * vocabularies it declares and of the rest of the workspace, ranked by how relevant they are to
 * the statement they are picked for, the document's own terms right after the required ones, how
 * often the document uses them there and how well they match, and only the relevant ones and its
 * own where any matches; and the languages literals are tagged
 * with. The terms of the store, and their labels and prefixed names as the document sees them, are
 * read once per version of it, so a keystroke only matches and ranks them. A search waits until
 * the workspace is indexed, so it never answers from a store that is still being filled.
 */
export class TermCatalogueService {
	private _index?: TermIndex;

	private _documentTerms?: DocumentTerms;

	private _languages?: { version: number; languages: readonly string[] };

	/**
	 * Create the catalogue.
	 * @param _vocabulary The vocabulary repository over the store.
	 * @param _prefixLookup Tells the prefixes the workspace uses for namespaces the document does not declare.
	 * @param _icons Tells the glyphs of terms.
	 * @param _relevance Tells how relevant terms are to the statement they are picked for.
	 * @param _schema Tells the languages the schema expects of the literals of a predicate.
	 * @param _usage Tells how the document uses its terms.
	 * @param _whenIndexed Resolves once the workspace is indexed.
	 */
	constructor(
		private readonly _vocabulary: VocabularyRepository,
		private readonly _prefixLookup: IPrefixLookupService,
		private readonly _icons: StoreIconResolver,
		private readonly _relevance: TermRelevanceService,
		private readonly _schema: PropertySchemaService,
		private readonly _usage: DocumentUsageService,
		private readonly _whenIndexed: () => Promise<void>
	) { }

	/**
	 * Search the terms of a type for typed text, for a document, the relevant ones to the statement
	 * they are picked for first where the search tells the statement, by the schema of the types of
	 * the resource and the usage of the document; where any relevant term matches, only those.
	 * @param search The search.
	 * @param context The document the terms are picked for.
	 * @param subjectTypes The types of the resource of the statement, where the caller knows them
	 * from the document; else they are read from the store.
	 * @returns The matching terms, best first.
	 */
	async search(search: TermSearch, context: ITokenizedDocumentContext, subjectTypes?: readonly string[]): Promise<ResourceOptionData[]> {
		await this._whenIndexed();

		const statement = search.statement;
		const lookup = statement ? this._relevance.createLookup(search.targetType, statement, context, subjectTypes ?? this._getSubjectTypes(statement, context)) : undefined;
		const documentTerms = this._getDocumentTerms(context);
		const entries = Array.from(this._candidatesOf(search.targetType, documentTerms), iri => this._entryOf(iri, documentTerms));
		const relevances = new Map<string, Partial<TermRelevanceData> | undefined>();
		const relevanceOf = (entry: TermEntry): Partial<TermRelevanceData> | undefined => {
			if (!relevances.has(entry.iri)) {
				relevances.set(entry.iri, _withOwnNamespace(lookup?.(entry.iri), entry.iri, documentTerms.ownNamespace));
			}

			return relevances.get(entry.iri);
		};
		const ranked = rankTerms(entries, search.text, entry => getRankingKeys(search.targetType, entry, relevanceOf(entry)));
		const focused = focusTerms(ranked, relevanceOf);

		return focused.slice(0, Math.max(0, search.limit)).map(entry => this._optionOf(entry, relevanceOf(entry)));
	}

	/**
	 * The terms of the store of all types a search looks at: its classes, properties, datatypes,
	 * individuals and concepts, read once per version of the store.
	 * @returns The IRIs, each once.
	 */
	getTermIris(): ReadonlySet<string> {
		const index = this._getIndex();

		if (!index.all) {
			index.all = new Set(Object.values(index.terms).flat());
		}

		return index.all;
	}

	/**
	 * Get the types the store knows of the resource of a statement in the graphs of a document,
	 * inferred ones included where the store has a reasoner.
	 * @param statement The statement.
	 * @param context The document.
	 * @returns The type IRIs, each once; none where the statement names no resource.
	 */
	private _getSubjectTypes(statement: TermSearchStatement, context: ITokenizedDocumentContext): string[] {
		if (!statement.subject) {
			return [];
		}

		const store = this._vocabulary.store;
		const types = new Set<string>();

		for (const quad of store.matchAll(context.graphs, statement.subject, rdf.type, null, store.reasoner ? true : false)) {
			if (quad.object.termType === 'NamedNode') {
				types.add(quad.object.value);
			}
		}

		return Array.from(types);
	}

	/**
	 * The languages a literal is tagged with, most likely first, which the tag picker offers after
	 * those of the card. For a literal of a predicate in a document: those the schema allows with
	 * `sh:languageIn`, then those the document tags literals of the predicate with, then those of
	 * the other literals of the document, each by how often; then those of the workspace, the most
	 * used first. The languages of the workspace are read once per version of the store, and only
	 * once the workspace is indexed.
	 * @param context The document the literal is in; none for the languages of the workspace only.
	 * @param statement The statement of the literal, whose predicate and resource tell the schema.
	 * @returns The language tags, as the store holds them, each once.
	 */
	async getWorkspaceLanguages(context?: ITokenizedDocumentContext, statement?: TermSearchStatement): Promise<readonly string[]> {
		await this._whenIndexed();

		const version = this._vocabulary.store.version;

		if (this._languages?.version !== version) {
			const usage = this._vocabulary.getLanguageTagUsageStats(undefined);

			this._languages = { version, languages: _sortByCount(new Map(Object.entries(usage))) };
		}

		if (!context) {
			return this._languages.languages;
		}

		const usage = this._usage.getStatistics(context);
		const predicate = statement?.predicate;
		const allowed = predicate ? this._schema.getValueExpectation(predicate, this._getSubjectTypes(statement, context)).languages : [];
		const ofPredicate = predicate ? _sortByCount(usage.getLanguageCounts(predicate)) : [];

		return Array.from(new Set([...allowed, ...ofPredicate, ..._sortByCount(usage.getLanguageCounts()), ...this._languages.languages]));
	}

	/**
	 * The IRIs a search of a type looks at: the terms of the store of that type, and those the
	 * document uses as that type besides.
	 * @param targetType The type of terms.
	 * @param documentTerms The terms of the document.
	 * @returns The IRIs, each once.
	 */
	private _candidatesOf(targetType: TermSearchTargetType, documentTerms: DocumentTerms): Set<string> {
		return new Set([...this._getIndex().terms[targetType], ...documentTerms.uses[targetType] ?? []]);
	}

	/**
	 * The entry of a term for a document, read once per version of the store: its label, its
	 * prefixed name by the prefixes of the document, else by the prefix the workspace uses for its
	 * namespace, which the document would then declare, and where it comes from.
	 * @param iri The IRI of the term.
	 * @param documentTerms The terms of the document.
	 * @returns The entry.
	 */
	private _entryOf(iri: string, documentTerms: DocumentTerms): TermEntry {
		const cached = documentTerms.entries.get(iri);

		if (cached) {
			return cached;
		}

		const context = documentTerms.context;
		const label = context.getResourceLabel(iri).value;
		const prefixedName = getPrefixedName(context.namespaces, iri);
		const described = documentTerms.described.has(iri);
		const entry: TermEntry = prefixedName !== undefined
			? { iri, label, prefixedName, source: described ? 'document' : 'declared' }
			: { iri, label, source: described ? 'document' : 'workspace', ...this._proposalOf(iri, documentTerms) };

		documentTerms.entries.set(iri, entry);

		return entry;
	}

	/**
	 * The prefixed name of a term whose namespace the document declares no prefix for, by the prefix
	 * the workspace uses for the namespace, which the document would declare. The prefix is looked
	 * up once per namespace. A document whose syntax writes no prefixed names, such as N-Triples,
	 * is proposed none.
	 * @param iri The IRI of the term.
	 * @param documentTerms The terms of the document.
	 * @returns The prefixed name and the prefix to declare, or nothing where the term is written by
	 * its IRI.
	 */
	private _proposalOf(iri: string, documentTerms: DocumentTerms): Pick<TermEntry, 'prefixedName' | 'missingPrefix'> {
		const namespace = Uri.getNamespaceIri(iri);
		const localName = iri.slice(namespace.length);

		if (!documentTerms.writesPrefixedNames || !isPlainLocalName(localName)) {
			return {};
		}

		if (!documentTerms.proposals.has(namespace)) {
			documentTerms.proposals.set(namespace, this._missingPrefixOf(namespace, documentTerms.context));
		}

		const missingPrefix = documentTerms.proposals.get(namespace);

		return missingPrefix ? { prefixedName: `${missingPrefix.prefix}:${localName}`, missingPrefix } : {};
	}

	/**
	 * The prefix the document would declare for a namespace: the one the workspace uses for it,
	 * where it is valid, not empty and not declared by the document for another namespace.
	 * @param namespace The namespace IRI.
	 * @param context The document.
	 * @returns The prefix and the namespace, or `undefined` when none is proposed.
	 */
	private _missingPrefixOf(namespace: string, context: ITokenizedDocumentContext): ResourceOptionData['missingPrefix'] {
		const prefix = this._prefixLookup.getPrefixForIri(context.uri.toString(), namespace, '');

		if (prefix === '' || !isValidPrefix(prefix) || context.namespaces[prefix] !== undefined) {
			return undefined;
		}

		return { prefix, namespace };
	}

	/**
	 * The option of a term.
	 * @param entry The entry of the term.
	 * @param relevance How relevant the term is to the statement it is picked for, if anything tells.
	 * @returns The option.
	 */
	private _optionOf(entry: TermEntry, relevance: Partial<TermRelevanceData> | undefined): ResourceOptionData {
		return {
			subject: RdfDataFactory.namedNode(entry.iri),
			label: entry.label,
			prefixedName: entry.prefixedName,
			iconName: this._icons.resolve(entry.iri),
			source: entry.source,
			...relevance,
			missingPrefix: entry.missingPrefix
		};
	}

	/**
	 * The terms of the store by type, read anew once the store changed.
	 * @returns The index.
	 */
	private _getIndex(): TermIndex {
		const version = this._vocabulary.store.version;

		if (this._index?.version !== version) {
			this._index = { version, terms: this._readTerms() };
		}

		return this._index;
	}

	/**
	 * Read the terms of each type from all graphs of the store.
	 * @returns The IRIs of the terms of each type.
	 */
	private _readTerms(): Record<TermSearchTargetType, readonly string[]> {
		const vocabulary = this._vocabulary;
		const predicate = Array.from(vocabulary.getProperties(undefined));
		const classes = Array.from(vocabulary.getClasses(undefined));
		const datatype = Array.from(vocabulary.getSubjectsOfType(undefined, RDFS.Datatype));
		const resources = new Set([
			...classes,
			...predicate,
			...vocabulary.getIndividuals(undefined),
			...vocabulary.getConcepts(undefined),
			...vocabulary.getConceptSchemes(undefined)
		]);

		return { predicate, class: classes, resource: Array.from(resources), datatype };
	}

	/**
	 * The terms of a document, read anew once the store or the prefixes of the document changed: a
	 * prefix declared changes no statement, and so not the store.
	 * @param context The document.
	 * @returns The terms.
	 */
	private _getDocumentTerms(context: ITokenizedDocumentContext): DocumentTerms {
		const version = this._vocabulary.store.version;
		const namespacesKey = JSON.stringify(Object.entries(context.namespaces));
		const cached = this._documentTerms;

		if (cached?.version === version && cached.context === context && cached.namespacesKey === namespacesKey) {
			return cached;
		}

		const usage = this._usage.getStatistics(context);
		const subjects = usage.getSubjects();
		const predicates = usage.getPredicates();
		const types = Array.from(usage.getTypeCounts().keys());
		const described = new Set([...subjects, ...predicates]);
		const uses = { predicate: predicates, class: types, resource: Array.from(new Set([...subjects, ...types])) };
		const ownNamespace = context.namespaces[''] ?? getCommonNamespace(subjects.filter(subject => !subject.startsWith('_:')));

		// A query declares prefixes as Turtle does, though its terms are not written by a serializer.
		const writesPrefixedNames = context.syntax === RdfSyntax.Sparql || TermSerializer.forSyntax(context.syntax).abbreviates;

		this._documentTerms = { version, context, namespacesKey, writesPrefixedNames, described, uses, ownNamespace, entries: new Map(), proposals: new Map() };

		return this._documentTerms;
	}
}

/**
 * Tell how relevant a term is, with whether it is in the namespace of the document's own terms.
 * @param relevance How relevant the term is to the statement, if a statement is told.
 * @param iri The IRI of the term.
 * @param ownNamespace The namespace of the document's own terms, if it has one.
 * @returns The relevance; `undefined` where nothing tells.
 */
function _withOwnNamespace(relevance: TermRelevanceData | undefined, iri: string, ownNamespace: string | undefined): Partial<TermRelevanceData> | undefined {
	return ownNamespace !== undefined && getNamespace(iri) === ownNamespace ? { ...relevance, ownNamespace: true } : relevance;
}

/**
 * The keys of counts, the most counted first, and alphabetically where counted as often.
 * @param counts The counts.
 * @returns The keys.
 */
function _sortByCount(counts: ReadonlyMap<string, number>): string[] {
	return Array.from(counts.keys()).sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b));
}
