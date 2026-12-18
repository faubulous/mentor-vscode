import * as rdfjs from '@rdfjs/types';
import { Store } from '@faubulous/mentor-rdf';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { DataFactory } from 'rdf-data-factory';
import { EvaluatorSpikeBench } from './evaluator-spike-bench';
import { IndexLayoutVariant } from './index-layout-variant';
import { ShaclCorpusGenerator } from './shacl-corpus-generator';

const factory = new DataFactory();

/**
 * The URI of the 50k-triple document, loaded as an extra file as in the evaluator spike.
 */
export const LARGE_DOCUMENT_URI = 'file:///perf/documents/document-50k.ttl';

/**
 * The time a reload of one file took, split by step, in milliseconds.
 */
export interface ReloadTiming {
	/**
	 * Removing the file's graph and its inference graph.
	 */
	removeMs: number;

	/**
	 * Adding the asserted statements again.
	 */
	addMs: number;

	/**
	 * Running the reasoner over the file's graph.
	 */
	inferMs: number;
}

/**
 * Mentor's store with one index layout, loaded the way the evaluator spike
 * loads it: the indexing pipeline (parse, load, OWL reasoner) for every file,
 * the framework vocabularies without inference, the presets 1.1.0 as shapes,
 * and the workspace graph view over the asserted graphs of files and framework.
 */
export class IndexLayoutWorkspace {
	/**
	 * The spike's bench with the variant installed into its store.
	 */
	readonly spike = new EvaluatorSpikeBench();

	/**
	 * The document contexts of the loaded files, by URI, in load order.
	 */
	readonly contexts = new Map<string, IDocumentContext>();

	/**
	 * The asserted graph of each loaded file, by file URI, in load order; kept
	 * when the document contexts are released.
	 */
	readonly fileGraphs = new Map<string, string>();

	/**
	 * Creates the store of a variant; nothing is loaded yet.
	 * @param variant The index layout.
	 */
	constructor(readonly variant: IndexLayoutVariant) {
		variant.install(this.spike.bench.store);
	}

	/**
	 * Mentor's store.
	 */
	get store(): Store {
		return this.spike.bench.store;
	}

	/**
	 * Generates the corpus of the evaluator spike, in the spike's order so the
	 * seeded generator produces the same files: the 50k-triple mixed document,
	 * then the workspace (the large vocabulary last).
	 * @param fileCount The number of workspace files.
	 * @returns The Turtle texts by URI, the 50k document first.
	 */
	static generateCorpus(fileCount: number): Map<string, string> {
		const generator = new ShaclCorpusGenerator(42);
		const corpus = new Map<string, string>([[LARGE_DOCUMENT_URI, generator.generateDocument(50000, 'mixed', 1002)]]);

		for (const [uri, text] of generator.generateWorkspace(fileCount)) {
			corpus.set(uri, text);
		}

		return corpus;
	}

	/**
	 * Loads the framework vocabularies, the presets and every file of the corpus.
	 * @param corpus The Turtle texts by URI.
	 * @returns The time the files took (parse, load, infer), without framework and presets, in milliseconds.
	 */
	async load(corpus: Map<string, string>): Promise<number> {
		await this.spike.loadFrameworkAndShapes();

		const start = performance.now();

		for (const [uri, text] of corpus) {
			const context = (await this.spike.loadDocument(uri, text)).context;

			this.contexts.set(uri, context);
			this.fileGraphs.set(uri, context.graphs.find(graph => !this.store.isInferenceGraph(graph))!);
		}

		const elapsed = performance.now() - start;

		this.variant.verify(this.store);

		return elapsed;
	}

	/**
	 * Releases what the workspace holds, for a workspace that is discarded: the
	 * pipeline stays reachable through the mocked VS Code event registrations,
	 * so the store's indexes and the document contexts are dropped explicitly.
	 */
	release(): void {
		const internals = this.store as unknown as { _store: unknown; _ds: rdfjs.DatasetCore };
		const empty = this.variant.createRdfStore();

		internals._store = empty;
		internals._ds = empty.asDataset();

		this.releaseDocumentContexts();
		this.fileGraphs.clear();
	}

	/**
	 * Drops the document contexts (parse results, tokens), which the store does
	 * not need; the file graphs stay known.
	 */
	releaseDocumentContexts(): void {
		const contextService = this.spike.bench['_contextService'] as { contexts: Record<string, unknown> };

		for (const key of Object.keys(contextService.contexts)) {
			delete contextService.contexts[key];
		}

		this.contexts.clear();
	}

	/**
	 * Returns the URIs of the workspace files, without the 50k document.
	 * @returns The URIs.
	 */
	getWorkspaceFileUris(): string[] {
		return [...this.fileGraphs.keys()].filter(uri => uri !== LARGE_DOCUMENT_URI);
	}

	/**
	 * Returns the asserted statements of a loaded file, with their graph.
	 * @param uri The URI of the file.
	 * @returns The statements.
	 */
	getFileQuads(uri: string): rdfjs.Quad[] {
		return [...this.store.matchQuads(null, null, null, factory.namedNode(this.getFileGraphUri(uri)))];
	}

	/**
	 * Reloads a file as the store sees it: removes its graph and inference graph,
	 * adds its statements again and runs the reasoner (no parsing).
	 * @param uri The URI of the file.
	 * @param quads The asserted statements of the file, with their graph.
	 * @returns The time of each step.
	 */
	reloadFile(uri: string, quads: rdfjs.Quad[]): ReloadTiming {
		const graphUri = this.getFileGraphUri(uri);
		const removeStart = performance.now();

		this.store.deleteGraphs([graphUri], true);

		const addStart = performance.now();

		for (const quad of quads) {
			this.store.add(quad);
		}

		const inferStart = performance.now();

		this.store.executeInference(graphUri);

		const end = performance.now();

		return { removeMs: addStart - removeStart, addMs: inferStart - addStart, inferMs: end - inferStart };
	}

	/**
	 * Returns the asserted graph of a loaded file.
	 * @param uri The URI of the file.
	 * @returns The graph URI.
	 */
	getFileGraphUri(uri: string): string {
		const graphUri = this.fileGraphs.get(uri);

		if (!graphUri) {
			throw new Error(`The file ${uri} is not loaded.`);
		}

		return graphUri;
	}

	/**
	 * Counts the inferred statements of a loaded file.
	 * @param uri The URI of the file.
	 * @returns The number of statements in its inference graph.
	 */
	countInferredQuads(uri: string): number {
		const inferenceGraphUri = this.store.reasoner!.targetUriGenerator.getGraphUri(this.getFileGraphUri(uri));

		return this.store.countQuads(null, null, null, factory.namedNode(inferenceGraphUri));
	}

	/**
	 * Returns the term of a graph.
	 * @param graphUri The URI of the graph.
	 * @returns The named node.
	 */
	static toGraphTerm(graphUri: string): rdfjs.NamedNode {
		return factory.namedNode(graphUri);
	}
}
