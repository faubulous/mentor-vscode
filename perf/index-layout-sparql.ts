import * as rdfjs from '@rdfjs/types';
import { QueryEngine } from '@comunica/query-sparql';
import { Store } from '@faubulous/mentor-rdf';

/**
 * The RDF/JS sources a query can run against.
 */
export type SparqlSourceKind = 'mentor' | 'with-count';

/**
 * Runs SPARQL queries with Comunica over the union of Mentor's store, the way
 * Mentor's query service does (an `rdfjs` source, `unionDefaultGraph`), and
 * reads every binding.
 */
export class IndexLayoutSparql {
	private readonly _engine = new QueryEngine();

	/**
	 * Returns an incoming-links query for an IRI.
	 * @param iri The IRI.
	 * @returns The query text.
	 */
	static createIncomingLinksQuery(iri: rdfjs.NamedNode): string {
		return `SELECT ?s ?p WHERE { ?s ?p <${iri.value}> }`;
	}

	/**
	 * Returns a join of the instances of a class with their incoming links.
	 * @param classTerm The class.
	 * @returns The query text.
	 */
	static createInstanceLinksQuery(classTerm: rdfjs.NamedNode): string {
		return `SELECT * WHERE { ?x a <${classTerm.value}> . ?s ?p ?x } LIMIT 1000`;
	}

	/**
	 * Runs a query and reads every binding.
	 * @param store Mentor's store.
	 * @param query The query text.
	 * @param kind `mentor`: the store's `asSource()` as Mentor passes it (only
	 *  `match`, so Comunica counts cardinalities by reading `match`);
	 *  `with-count`: the same with the store's `countQuads`.
	 * @returns The number of bindings.
	 */
	async run(store: Store, query: string, kind: SparqlSourceKind): Promise<number> {
		const bindings = await this._engine.queryBindings(query, { sources: [{ type: 'rdfjs', value: this._createSource(store, kind) }], unionDefaultGraph: true } as never);
		const results = await bindings.toArray();

		return results.length;
	}

	/**
	 * Creates the source of a store.
	 */
	private _createSource(store: Store, kind: SparqlSourceKind): rdfjs.Source {
		const source = store.asSource() as rdfjs.Source & { countQuads?: Store['countQuads'] };

		if (kind === 'with-count') {
			source.countQuads = (subject, predicate, object, graph) => store.countQuads(subject, predicate, object, graph);
		}

		return source;
	}
}
