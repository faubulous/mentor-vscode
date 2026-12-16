import { Store } from '@faubulous/mentor-rdf';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { DocumentUsageStatistics } from './document-usage-statistics';

/**
 * The statistics of a document, read at the versions of its graphs.
 */
interface CachedStatistics {
	/**
	 * The graphs of the document with their versions when the statistics were read.
	 */
	readonly graphVersions: string;

	/**
	 * The statistics.
	 */
	readonly statistics: DocumentUsageStatistics;
}

/**
 * Counts how a document uses its terms, from the statements it asserts, so suggestions can follow
 * the conventions of the document: which types its subjects have, which predicates the subjects of
 * a type use, and which values, datatypes and languages each predicate has. The statistics of a
 * document are read in one pass and kept until one of its graphs changes, so typing in a field
 * never counts again.
 */
export class DocumentUsageService {
	/**
	 * The statistics of each document asked for.
	 */
	private readonly _statistics = new WeakMap<Pick<IDocumentContext, 'graphs'>, CachedStatistics>();

	/**
	 * Create a service.
	 * @param _store The store.
	 */
	constructor(private readonly _store: Store) { }

	/**
	 * Get how a document uses its terms.
	 * @param context The document.
	 * @returns The statistics of the statements the document asserts.
	 */
	getStatistics(context: Pick<IDocumentContext, 'graphs'>): DocumentUsageStatistics {
		const graphVersions = context.graphs.map(graph => `${graph} ${this._store.getGraphVersion(graph)}`).join('\n');
		const cached = this._statistics.get(context);

		if (cached?.graphVersions === graphVersions) {
			return cached.statistics;
		}

		const statistics = DocumentUsageStatistics.fromQuads(this._store.matchAll(context.graphs, null, null, null, false));

		this._statistics.set(context, { graphVersions, statistics });

		return statistics;
	}
}
