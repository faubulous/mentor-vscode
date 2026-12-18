import { Store, rdfs } from '@faubulous/mentor-rdf';

/**
 * The statements a document is validated against: the asserted statements of the workspace graph
 * and of the document's own graphs. Lookups read the store once across all graphs and keep the
 * statements of these graphs, rather than reading each of the many graphs of a workspace.
 */
export class WorkspaceGraph {
	/**
	 * @param _store The store.
	 * @param _workspaceGraphs The URIs of the graphs of the workspace graph.
	 * @param _documentGraphs The URIs of the graphs of the document.
	 */
	constructor(
		private readonly _store: Store,
		private readonly _workspaceGraphs: ReadonlySet<string>,
		private readonly _documentGraphs: readonly string[]
	) { }

	/**
	 * Whether an IRI is the subject of an asserted statement.
	 * @param iri The IRI.
	 */
	hasSubject(iri: string): boolean {
		for (const quad of this._store.matchAll(undefined, this._store.dataFactory.namedNode(iri), null, null, false)) {
			if (this._includes(quad.graph.value)) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Gives the direct super classes of a class that are named nodes, whether or not they are
	 * described themselves.
	 * @param classIri The IRI of the class.
	 */
	*getSuperClasses(classIri: string): Generator<string> {
		const yielded = new Set<string>();

		for (const quad of this._store.matchAll(undefined, this._store.dataFactory.namedNode(classIri), rdfs.subClassOf, null, false)) {
			const superClass = quad.object;

			if (superClass.termType === 'NamedNode' && this._includes(quad.graph.value) && !yielded.has(superClass.value)) {
				yielded.add(superClass.value);

				yield superClass.value;
			}
		}
	}

	/**
	 * Whether a graph belongs to the statements the document is validated against.
	 * @param graph The graph URI.
	 */
	private _includes(graph: string): boolean {
		return this._workspaceGraphs.has(graph) || this._documentGraphs.includes(graph);
	}
}
