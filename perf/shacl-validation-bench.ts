import * as vscode from 'vscode';
import { Store } from '@faubulous/mentor-rdf';
import { Validator } from 'shacl-engine';
import { DocumentContextService } from '@src/services/document/document-context-service';
import { DocumentFactory } from '@src/services/document/document-factory';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { ShaclValidatorEngine } from '@src/services/validation/shacl-validator-engine';
import { loadPresetShapeGraphs, PRESET_SHAPE_GRAPHS } from '@src/services/validation/presets';
import { MemoryUsageTester } from './memory-usage-tester';
import { ShaclCorpusGenerator } from './shacl-corpus-generator';
import { TargetResolutionProbe } from './target-resolution-probe';

/**
 * A set of shape graphs that is validated against as one, as a profile or
 * "all shapes apply" combines them.
 */
export interface ShapeSet {
	/**
	 * The name of the set in the result tables.
	 */
	name: string;

	/**
	 * The URIs of the shape graphs in the store.
	 */
	graphUris: string[];
}

/**
 * The cost of loading a document into the store, split as the indexer pays it.
 */
export interface DocumentLoadTiming {
	/**
	 * Tokenizing, reading the quads and applying them to the store, in milliseconds.
	 */
	parseAndLoadMs: number;

	/**
	 * Running the reasoner over the graph of the document, in milliseconds.
	 */
	inferMs: number;
}

/**
 * The cost and outcome of validating one document.
 */
export interface DocumentValidationTiming {
	/**
	 * Building the data dataset view over the graphs of the document, in milliseconds.
	 */
	extractMs: number;

	/**
	 * The validation through the engine, in milliseconds.
	 */
	validateMs: number;

	/**
	 * The part of the validation spent resolving targets, in milliseconds.
	 */
	targetMs: number;

	/**
	 * The number of focus nodes the shapes resolved.
	 */
	focusNodeCount: number;

	/**
	 * The number of validation results.
	 */
	resultCount: number;
}

/**
 * Drives the production code path of SHACL validation: the store with the OWL
 * reasoner and the document contexts of the indexing pipeline load the data,
 * `store.getDataset(graphs, false)` extracts it as the validation service does,
 * and the real {@link ShaclValidatorEngine} compiles and runs shacl-engine.
 */
export class ShaclValidationBench {
	/**
	 * The store holding the data and the shape graphs.
	 */
	readonly store: Store;

	/**
	 * The target resolution probe shared by every validator.
	 */
	readonly probe = new TargetResolutionProbe();

	private readonly _factory: DocumentFactory;

	private readonly _contextService: DocumentContextService;

	private readonly _corpusGenerator = new ShaclCorpusGenerator(42);

	constructor() {
		const pipeline = new MemoryUsageTester().createPipeline();

		this.store = pipeline.store;
		this._factory = pipeline.factory;
		this._contextService = pipeline.contextService;
	}

	/**
	 * Returns the generator of the data documents.
	 */
	get corpusGenerator(): ShaclCorpusGenerator {
		return this._corpusGenerator;
	}

	/**
	 * Loads the shape sets of the timings: a control without shapes, the bundled
	 * presets together and synthetic shapes graphs of the given sizes.
	 * @param syntheticShapeCounts The numbers of node shapes of the synthetic sets.
	 * @returns The shape sets, the control first.
	 */
	loadShapeSets(syntheticShapeCounts: number[]): ShapeSet[] {
		loadPresetShapeGraphs(this.store);

		const shapeSets: ShapeSet[] = [
			{ name: 'control (no shapes)', graphUris: ['file:///perf/shapes/none.ttl'] },
			{ name: 'presets 1.1.0', graphUris: PRESET_SHAPE_GRAPHS.map(graph => graph.graphIri) }
		];

		for (const shapeCount of syntheticShapeCounts) {
			const graphUri = `file:///perf/shapes/synthetic-${shapeCount}.ttl`;

			this.store.loadTurtle(this._corpusGenerator.generateShapesTurtle(shapeCount), graphUri, false);

			shapeSets.push({ name: `synthetic ${shapeCount}`, graphUris: [graphUri] });
		}

		return shapeSets;
	}

	/**
	 * Creates the document context of a file and loads the text into the store
	 * the way the indexer does: parse, load the triples, infer.
	 * @param uri The URI of the file.
	 * @param text The Turtle text.
	 * @returns The document context and the timing of the load.
	 */
	async loadDocument(uri: string, text: string): Promise<{ context: IDocumentContext; timing: DocumentLoadTiming }> {
		const documentUri = vscode.Uri.parse(uri);
		const context = this._factory.create(documentUri);

		this._contextService.contexts[documentUri.toString()] = context;

		const timing = await this.reloadDocument(context, text);

		return { context, timing };
	}

	/**
	 * Loads a new text of a loaded document, as after an edit: the document is
	 * parsed again and only the changed triples are applied, then inference runs.
	 * @param context The document context.
	 * @param text The new Turtle text.
	 * @returns The timing of the load.
	 */
	async reloadDocument(context: IDocumentContext, text: string): Promise<DocumentLoadTiming> {
		const loadStart = performance.now();

		context.parse(text);

		await context.loadTriples(text);

		const inferStart = performance.now();

		await context.infer();

		return { parseAndLoadMs: inferStart - loadStart, inferMs: performance.now() - inferStart };
	}

	/**
	 * Removes a document and its inference graph from the store.
	 * @param context The document context.
	 */
	unloadDocument(context: IDocumentContext): void {
		this.store.deleteGraphs([...context.graphs], true);

		delete this._contextService.contexts[context.uri.toString()];
	}

	/**
	 * Creates a new engine and compiles its validator for a shape set, which the
	 * engine otherwise does on the first validation with an empty cache.
	 * @param shapeSet The shape set.
	 * @returns The engine with the cached validator and the compile time in milliseconds.
	 */
	compileEngine(shapeSet: ShapeSet): { engine: ShaclValidatorEngine; compileMs: number; shapeCount: number } {
		const engine = new ShaclValidatorEngine(this.store);
		const start = performance.now();
		const validator: Validator = engine['_getValidator'](shapeSet.graphUris);
		const compileMs = performance.now() - start;
		const shapes = (validator as unknown as { shapes: Map<unknown, unknown> }).shapes;

		if (shapes.size > 0) {
			this.probe.attach(validator);
		}

		return { engine, compileMs, shapeCount: shapes.size };
	}

	/**
	 * Validates one document as the validation service does after a change.
	 * @param engine The engine with a compiled validator for the shape set.
	 * @param shapeSet The shape set.
	 * @param context The document context.
	 * @returns The timing and the outcome of the validation.
	 */
	async validateDocument(engine: ShaclValidatorEngine, shapeSet: ShapeSet, context: IDocumentContext): Promise<DocumentValidationTiming> {
		this.probe.reset();

		const extractStart = performance.now();
		const dataset = this.store.getDataset(context.graphs, false);
		const validateStart = performance.now();
		const result = await engine.validate(shapeSet.graphUris, dataset);
		const validateEnd = performance.now();

		return {
			extractMs: validateStart - extractStart,
			validateMs: validateEnd - validateStart,
			targetMs: this.probe.elapsedMs,
			focusNodeCount: this.probe.focusNodeCount,
			resultCount: result.results.length
		};
	}

	/**
	 * Counts the asserted triples of a document, without its inferred triples.
	 * @param context The document context.
	 * @returns The number of triples.
	 */
	countTriples(context: IDocumentContext): number {
		return this.store.getDataset(context.graphs, false).size;
	}
}
