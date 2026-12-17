import * as rdfjs from '@rdfjs/types';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { PRESET_SHAPE_GRAPHS } from '@src/services/validation/presets';
import { DataFactory } from 'rdf-data-factory';
import { ShaclValidationBench } from './shacl-validation-bench';
import { RdfValidateShaclEvaluator } from './validation-layer/rdf-validate-shacl-evaluator';
import { RecordingDataset } from './validation-layer/recording-dataset';
import { ShaclEngineEvaluator } from './validation-layer/shacl-engine-evaluator';
import { ShapeEvaluator } from './validation-layer/shape-evaluator';
import { TargetResolver } from './validation-layer/target-resolver';
import { ValidationLayer } from './validation-layer/validation-layer';
import { WorkspaceGraphView } from './validation-layer/workspace-graph-view';

const factory = new DataFactory();

/**
 * The engines of the spike.
 */
export type EngineName = 'shacl-engine' | 'rdf-validate-shacl';

/**
 * A layer with its engine, target resolution and recording view.
 */
export interface LayerSetup {
	/**
	 * The layer.
	 */
	layer: ValidationLayer;

	/**
	 * The engine.
	 */
	evaluator: ShapeEvaluator;

	/**
	 * Mentor's target resolution.
	 */
	resolver: TargetResolver;

	/**
	 * The recording view of the workspace graph.
	 */
	recording: RecordingDataset;
}

/**
 * Sets up the store of the spike: the indexing pipeline of the baseline (parse,
 * load, infer), the framework vocabularies, the bundled presets 1.1.0 as the
 * shapes graph, and the workspace graph over the asserted statements of the
 * loaded documents and the framework vocabularies.
 */
export class EvaluatorSpikeBench {
	/**
	 * The baseline bench that loads documents through the indexing pipeline.
	 */
	readonly bench = new ShaclValidationBench();

	/**
	 * The graphs of the workspace graph: framework vocabularies and loaded documents.
	 */
	readonly workspaceGraphUris = new Set<string>();

	/**
	 * The workspace graph.
	 */
	readonly workspaceGraph: WorkspaceGraphView;

	/**
	 * The statements of both presets.
	 */
	shapeQuads: rdfjs.Quad[] = [];

	constructor() {
		this.workspaceGraph = new WorkspaceGraphView(this.bench.store, this.workspaceGraphUris);
	}

	/**
	 * Loads the framework vocabularies (asserted only) and the presets.
	 */
	async loadFrameworkAndShapes(): Promise<void> {
		const store = this.bench.store;
		const graphsBefore = new Set(store.getGraphs());

		await store.loadFrameworkOntologies(false);

		for (const graphUri of store.getGraphs()) {
			if (!graphsBefore.has(graphUri)) {
				this.workspaceGraphUris.add(graphUri);
			}
		}

		this.bench.loadShapeSets([]);
		this.shapeQuads = PRESET_SHAPE_GRAPHS.flatMap(graph => [...store.matchQuads(null, null, null, factory.namedNode(graph.graphIri))]);
	}

	/**
	 * Loads a document through the indexing pipeline and adds its asserted graphs to the workspace graph.
	 * @param uri The URI of the document.
	 * @param text The Turtle text.
	 * @returns The context and the load time (parse + load + infer) in milliseconds.
	 */
	async loadDocument(uri: string, text: string): Promise<{ context: IDocumentContext; loadMs: number }> {
		const { context, timing } = await this.bench.loadDocument(uri, text);

		for (const graphUri of this.getAssertedGraphs(context)) {
			this.workspaceGraphUris.add(graphUri);
		}

		return { context, loadMs: timing.parseAndLoadMs + timing.inferMs };
	}

	/**
	 * Unloads a document and removes its graphs from the workspace graph.
	 * @param context The document context.
	 */
	unloadDocument(context: IDocumentContext): void {
		for (const graphUri of context.graphs) {
			this.workspaceGraphUris.delete(graphUri);
		}

		this.bench.unloadDocument(context);
	}

	/**
	 * Returns the asserted graphs of a document, without inference graphs.
	 * @param context The document context.
	 * @returns The graph URIs.
	 */
	getAssertedGraphs(context: IDocumentContext): string[] {
		return context.graphs.filter(graphUri => !this.bench.store.isInferenceGraph(graphUri));
	}

	/**
	 * Returns the asserted statements of a document.
	 * @param context The document context.
	 * @returns The statements.
	 */
	getDocumentQuads(context: IDocumentContext): rdfjs.Quad[] {
		return this.getAssertedGraphs(context).flatMap(graphUri => [...this.bench.store.matchQuads(null, null, null, factory.namedNode(graphUri))]);
	}

	/**
	 * Creates an engine.
	 * @param name The engine.
	 * @returns A new, unbuilt evaluator.
	 */
	createEvaluator(name: EngineName): ShapeEvaluator {
		return name === 'shacl-engine' ? new ShaclEngineEvaluator() : new RdfValidateShaclEvaluator();
	}

	/**
	 * Sets up a layer over the workspace graph as it is now: target resolution
	 * with the data's hierarchy and a built engine (for shacl-engine with the
	 * data's `rdfs:subClassOf` statements).
	 * @param evaluator The engine.
	 * @param isRecording Whether the layer records patterns.
	 * @param data The data graph; by default the workspace graph view over the store.
	 * @returns The layer setup.
	 */
	createLayer(evaluator: ShapeEvaluator, isRecording = true, data: rdfjs.DatasetCore = this.workspaceGraph): LayerSetup {
		const resolver = new TargetResolver(this._createShapesDataset());
		const recording = new RecordingDataset(data);

		resolver.updateHierarchy(data);
		evaluator.rebuild(this.shapeQuads, resolver.getSubclassStatements(data));

		return { layer: new ValidationLayer(evaluator, resolver, recording, this.shapeQuads, isRecording), evaluator, resolver, recording };
	}

	/**
	 * Creates an indexed dataset of the shapes for target resolution.
	 */
	private _createShapesDataset(): rdfjs.DatasetCore {
		const store = this.bench.store;

		return store.getDataset(PRESET_SHAPE_GRAPHS.map(graph => graph.graphIri), false);
	}
}
