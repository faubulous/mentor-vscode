import 'reflect-metadata';
import * as os from 'os';
import * as rdfjs from '@rdfjs/types';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { DurationSamples } from './duration-samples';
import { EngineName, EvaluatorSpikeBench, LayerSetup } from './evaluator-spike-bench';
import { MarkdownTable } from './markdown-table';
import { ResourceEditGenerator } from './resource-edit-generator';
import { CompactResult } from './validation-layer/compact-result';
import { W3cCoreSuite } from './w3c-core-suite';

const ENGINES = (process.env.PERF_ENGINES ?? 'shacl-engine,rdf-validate-shacl').split(',') as EngineName[];

const SECTIONS = new Set((process.env.PERF_SECTIONS ?? 'workspace,memory,document,recompile,edits').split(','));

const DOCUMENT_INDEX = 1002;

const DOCUMENT_NAMESPACE = `http://example.org/perf/document/${DOCUMENT_INDEX}/`;

/**
 * The samples of one workspace pass variant.
 */
interface PassSamples {
	totalMs: DurationSamples;
	setupMs: DurationSamples;
	resolveMs: DurationSamples;
	pairCount: number;
	resultCount: number;
	patternCount: number;
	recordCount: number;
	patternShapes: Map<string, number>;
}

/**
 * The outcome of one workspace pass.
 */
interface PassOutcome {
	setup: LayerSetup;
	totalMs: number;
	setupMs: number;
	resolveMs: number;
}

/**
 * Measures the validation layer prototype of the evaluator spike
 * (faubulous/mentor#11) against the criteria of faubulous/mentor#9 with the
 * presets 1.1.0: a whole-workspace pass against indexing time, the result
 * memory against the index, a typical edit of the 50k-triple document, the
 * overhead of the recording view and the cost of rebuilding shacl-engine after
 * a hierarchy change. Every section warms up and interleaves its variants
 * round by round. Markdown goes to stdout, progress to stderr.
 *
 * Settings: `PERF_ROUNDS` (20), `PERF_WARMUP_ROUNDS` (3), `PERF_WORKSPACE_FILES`
 * (200), `PERF_WORKSPACE_ROUNDS` (20), `PERF_EDIT_ROUNDS` (40), `PERF_ENGINES`
 * and `PERF_SECTIONS` (comma-separated; all by default: workspace, memory,
 * document, recompile, edits).
 */
export class EvaluatorSpikeTiming {
	private readonly _spike = new EvaluatorSpikeBench();

	private readonly _roundCount = this._readIntegerSetting('PERF_ROUNDS', 20);

	private readonly _warmupRoundCount = this._readIntegerSetting('PERF_WARMUP_ROUNDS', 3);

	private readonly _workspaceFileCount = this._readIntegerSetting('PERF_WORKSPACE_FILES', 200);

	private readonly _workspaceRoundCount = this._readIntegerSetting('PERF_WORKSPACE_ROUNDS', 20);

	private readonly _editRoundCount = this._readIntegerSetting('PERF_EDIT_ROUNDS', 40);

	private _indexMb = 0;


	/**
	 * Runs every section.
	 */
	async run(): Promise<void> {
		this._printMachine();

		await this._spike.loadFrameworkAndShapes();

		const generator = this._spike.bench.corpusGenerator;
		const files = generator.generateWorkspace(this._workspaceFileCount);
		const document = await this._spike.loadDocument('file:///perf/documents/document-50k.ttl', generator.generateDocument(50000, 'mixed', DOCUMENT_INDEX));

		this._printCorpus(files, document.context);

		if (SECTIONS.has('workspace')) {
			await this._measureWorkspace(files);
		}

		const contexts = await this._loadWorkspaceMeasuringMemory(files);
		const sections: [string, () => Promise<void>][] = [
			['memory', () => this._measureResultMemory(contexts)],
			['document', () => this._measureDocument(document.context)],
			['recompile', () => this._measureRecompile(document.context)],
			['edits', () => this._measureEdits(document.context, contexts)]
		];

		for (const [name, measure] of sections) {
			if (SECTIONS.has(name)) {
				await measure();
			}
		}
	}

	/**
	 * Writes the machine, the runtime and the settings.
	 */
	private _printMachine(): void {
		const cpus = os.cpus();

		this._write('## Machine\n\n');
		this._write(`- CPU: ${cpus[0]?.model ?? 'unknown'} (${cpus.length} logical cores)\n`);
		this._write(`- Memory: ${Math.round(os.totalmem() / 1024 ** 3)} GB, OS: ${os.type()} ${os.release()}\n`);
		this._write(`- Node: ${process.version} (V8 ${process.versions.v8}), flags: ${process.execArgv.join(' ') || 'none'}\n`);
		this._write(`- Rounds: ${this._warmupRoundCount} warm-up + ${this._roundCount} measured; workspace: ${this._workspaceFileCount} files, ${this._workspaceRoundCount} rounds; edits: ${this._editRoundCount} rounds\n\n`);
	}

	/**
	 * Writes facts about the corpus: statements and whether the hierarchy has cycles.
	 * @param files The workspace files.
	 * @param document The 50k-triple document.
	 */
	private _printCorpus(files: Map<string, string>, document: IDocumentContext): void {
		const documentQuads = this._spike.getDocumentQuads(document);
		const subclassQuads = [...this._spike.workspaceGraph.match(null, this._spike.bench.store.dataFactory.namedNode('http://www.w3.org/2000/01/rdf-schema#subClassOf'))];

		this._write('## Corpus\n\n');
		this._write(`- 50k document: ${documentQuads.length.toLocaleString('en-US')} asserted statements; framework vocabularies and presets loaded; workspace: ${files.size} files\n`);
		this._write(`- \`rdfs:subClassOf\` cycle in the 50k document: ${W3cCoreSuite.hasSubclassCycle(documentQuads)}; in the framework vocabularies + 50k document: ${W3cCoreSuite.hasSubclassCycle(subclassQuads)} (the ontology generator writes \`ex:Class0 rdfs:subClassOf ex:Class0\`)\n\n`);
	}

	/**
	 * Measures the whole-workspace pass per engine against indexing: each round
	 * indexes the workspace (parse, load, infer), runs both passes in turn
	 * (order alternating), and unloads the workspace.
	 * @param files The workspace files.
	 */
	private async _measureWorkspace(files: Map<string, string>): Promise<void> {
		const indexingMs = new DurationSamples();
		const samples = new Map(ENGINES.map(engine => [engine, this._createPassSamples()]));
		const evaluators = new Map(ENGINES.map(engine => [engine, this._spike.createEvaluator(engine)]));

		await this._runRounds('workspace', this._workspaceRoundCount, async (isWarmup, round) => {
			const { contexts, loadMs } = await this._loadWorkspace(files);

			if (!isWarmup) {
				indexingMs.add(loadMs);
			}

			for (const engine of this._order(ENGINES, round)) {
				const outcome = await this._runPass(evaluators.get(engine)!, contexts);

				if (!isWarmup) {
					this._addPassSample(samples.get(engine)!, outcome);
				}
			}

			contexts.forEach(context => this._spike.unloadDocument(context));
		});

		this._printWorkspaceTables(samples, indexingMs);
	}

	/**
	 * Runs one workspace pass with a new layer: hierarchy and engine build, then
	 * per document target resolution and validation of the pairs not seen yet.
	 * @param evaluator The engine.
	 * @param contexts The documents.
	 * @param data The data graph; by default the workspace graph view over the store.
	 * @returns The outcome with the layer.
	 */
	private async _runPass(evaluator: ReturnType<EvaluatorSpikeBench['createEvaluator']>, contexts: IDocumentContext[], data?: rdfjs.DatasetCore): Promise<PassOutcome> {
		const start = performance.now();
		const setup = this._spike.createLayer(evaluator, true, data);
		const setupMs = performance.now() - start;

		let resolveMs = 0;

		for (const context of contexts) {
			const resolveStart = performance.now();
			const pairs = setup.resolver.resolveDocument(setup.recording, this._spike.getDocumentQuads(context));

			resolveMs += performance.now() - resolveStart;

			await setup.layer.validatePairs(pairs);
		}

		return { setup, totalMs: performance.now() - start, setupMs, resolveMs };
	}

	/**
	 * Writes the tables of the workspace pass.
	 */
	private _printWorkspaceTables(samples: Map<EngineName, PassSamples>, indexingMs: DurationSamples): void {
		const table = new MarkdownTable(['variant', 'pairs', 'results', 'total median ms', 'total p90 ms', 'hierarchy + engine build median ms', 'target resolution median ms', 'vs. indexing (median)', 'criterion ≤ indexing'], [1, 2, 3, 4, 5, 6]);
		const patternTable = new MarkdownTable(['engine', 'distinct patterns', 'pattern records', 'pattern shapes (s p o bound, - wildcard)'], [1, 2]);

		for (const [engine, sample] of samples) {
			const ratio = sample.totalMs.median / indexingMs.median;

			table.addRow([engine, sample.pairCount, sample.resultCount, sample.totalMs.median, sample.totalMs.p90, sample.setupMs.median, sample.resolveMs.median, `${ratio.toFixed(2)}×`, ratio <= 1 ? 'pass' : 'fail']);
			patternTable.addRow([engine, sample.patternCount, sample.recordCount, [...sample.patternShapes].map(([shape, count]) => `\`${shape}\`: ${count}`).join(', ')]);
		}

		table.addRow(['*indexing (parse + load + infer)*', '', '', indexingMs.median, indexingMs.p90, '', '', '', '']);

		this._write(`## 1. Workspace pass (${this._workspaceFileCount} files, presets 1.1.0, recording on)\n\n${table.toString()}\n`);
		this._write(`### Recorded patterns of a workspace pass\n\n${patternTable.toString()}\n`);
	}

	/**
	 * Loads the workspace for the remaining sections and writes the memory the index retains.
	 * @param files The workspace files.
	 * @returns The document contexts.
	 */
	private async _loadWorkspaceMeasuringMemory(files: Map<string, string>): Promise<IDocumentContext[]> {
		const before = await this._getCollectedHeapUsedMb();
		const { contexts } = await this._loadWorkspace(files);
		const after = await this._getCollectedHeapUsedMb();

		this._indexMb = after - before;

		return contexts;
	}

	/**
	 * Measures the memory a workspace pass retains per engine: engine and
	 * target resolution, pair table and dependency records, and the compact
	 * results alone.
	 * @param contexts The documents of the workspace.
	 */
	private async _measureResultMemory(contexts: IDocumentContext[]): Promise<void> {
		const table = new MarkdownTable(['engine', 'results', 'engine build + targets MB', 'pairs + dependency records MB', 'compact results MB', 'results vs. index', 'criterion ≤ 10 %'], [1, 2, 3, 4]);

		for (const engine of ENGINES) {
			const start = await this._getCollectedHeapUsedMb();
			const setup = this._spike.createLayer(this._spike.createEvaluator(engine));
			const afterSetup = await this._getCollectedHeapUsedMb();

			for (const context of contexts) {
				await setup.layer.validateDocument(this._spike.getDocumentQuads(context));
			}

			const afterPass = await this._getCollectedHeapUsedMb();
			const results = setup.layer.getResults();

			setup.layer.clear();

			const resultsOnly = await this._getCollectedHeapUsedMb();
			const resultsMb = resultsOnly - afterSetup;
			const share = resultsMb / this._indexMb;

			table.addRow([engine, results.length, afterSetup - start, afterPass - resultsOnly, resultsMb, `${(share * 100).toFixed(1)} %`, share <= 0.1 ? 'pass' : 'fail']);
		}

		this._write(`## 2. Memory (heap used after forced GC; index of the ${this._workspaceFileCount}-file workspace: ${this._indexMb.toFixed(0)} MB)\n\n${table.toString()}\n`);
	}

	/**
	 * Measures the full validation of the 50k-triple document through the
	 * layer, with and without recording, per engine, with built engines; and as
	 * a reference the engine alone on the document's own graph (its own target
	 * resolution, no layer, results counted but not kept compact), as today.
	 * @param document The document.
	 * @param data The data graph of the layer; by default the workspace graph view over the store.
	 * @param title The title of the section.
	 */
	private async _measureDocument(document: IDocumentContext, data?: rdfjs.DatasetCore, title = '3. Full validation of the 50k document'): Promise<void> {
		const documentQuads = this._spike.getDocumentQuads(document);
		const documentGraph = this._spike.bench.store.getDataset(this._spike.getAssertedGraphs(document), false);
		const variants = ENGINES.flatMap(engine => {
			const recording = this._spike.createLayer(this._spike.createEvaluator(engine), true, data);
			const plain = this._spike.createLayer(this._spike.createEvaluator(engine), false, data);
			const alone = this._spike.createLayer(this._spike.createEvaluator(engine), false);

			return [
				{ engine, mode: 'layer, recording on', run: () => this._validateDocument(recording, documentQuads) },
				{ engine, mode: 'layer, recording off', run: () => this._validateDocument(plain, documentQuads) },
				{ engine, mode: 'engine alone (reference)', run: async () => ({ pairCount: Number.NaN, resultCount: await alone.evaluator.validateGraph(documentGraph) }) }
			].map(variant => ({ ...variant, samples: new DurationSamples(), pairCount: 0, resultCount: 0 }));
		});

		await this._runRounds('document', this._roundCount, async (isWarmup, round) => {
			for (const variant of this._order(variants, round)) {
				const start = performance.now();
				const counts = await variant.run();

				if (!isWarmup) {
					variant.samples.add(performance.now() - start);
				}

				variant.pairCount = counts.pairCount;
				variant.resultCount = counts.resultCount;
			}
		});

		this._printDocumentTable(variants, title);
	}

	/**
	 * Validates a document through a layer from scratch.
	 * @returns The numbers of pairs and results.
	 */
	private async _validateDocument(setup: LayerSetup, documentQuads: ReturnType<EvaluatorSpikeBench['getDocumentQuads']>): Promise<{ pairCount: number; resultCount: number }> {
		setup.layer.clear();

		await setup.layer.validateDocument(documentQuads);

		return { pairCount: setup.layer.pairCount, resultCount: setup.layer.resultCount };
	}

	/**
	 * Writes the table of the document validation.
	 */
	private _printDocumentTable(variants: { engine: EngineName; mode: string; samples: DurationSamples; pairCount: number; resultCount: number }[], title: string): void {
		const table = new MarkdownTable(['engine', 'variant', 'pairs', 'results', 'median ms', 'p90 ms', 'recording overhead (median)'], [2, 3, 4, 5]);

		for (const variant of variants) {
			const plain = variants.find(other => other.engine === variant.engine && other.mode === 'layer, recording off')!;
			const overhead = variant.mode === 'layer, recording on' ? `${((variant.samples.median / plain.samples.median - 1) * 100).toFixed(1)} %` : '';

			table.addRow([variant.engine, variant.mode, Number.isNaN(variant.pairCount) ? '' : variant.pairCount, variant.resultCount, variant.samples.median, variant.samples.p90, overhead]);
		}

		this._write(`## ${title} (engine built; baseline today: 413 ms)\n\n${table.toString()}\n`);
	}

	/**
	 * Measures rebuilding the engines after a hierarchy change: reading the
	 * data's `rdfs:subClassOf` statements, rebuilding, compiling every shape,
	 * and the first full validation of the 50k document after the rebuild
	 * against a warm one; also the layer's own hierarchy update.
	 * @param document The 50k-triple document.
	 */
	private async _measureRecompile(document: IDocumentContext): Promise<void> {
		const documentQuads = this._spike.getDocumentQuads(document);
		const variants = [
			{ name: 'shacl-engine, shapes + data hierarchy', engine: 'shacl-engine' as EngineName, withHierarchy: true },
			{ name: 'shacl-engine, shapes only (control)', engine: 'shacl-engine' as EngineName, withHierarchy: false },
			{ name: 'rdf-validate-shacl, shapes only', engine: 'rdf-validate-shacl' as EngineName, withHierarchy: false }
		].map(variant => ({ ...variant, setup: this._spike.createLayer(this._spike.createEvaluator(variant.engine)), readMs: new DurationSamples(), hierarchyMs: new DurationSamples(), rebuildMs: new DurationSamples(), compileMs: new DurationSamples(), firstMs: new DurationSamples(), warmMs: new DurationSamples(), subclassCount: 0 }));

		await this._runRounds('recompile', this._roundCount, async (isWarmup, round) => {
			for (const variant of this._order(variants, round)) {
				const { setup } = variant;
				const t0 = performance.now();
				const subclassQuads = variant.withHierarchy ? setup.resolver.getSubclassStatements(this._spike.workspaceGraph) : [];
				const t1 = performance.now();

				setup.resolver.updateHierarchy(this._spike.workspaceGraph);

				const t2 = performance.now();

				setup.evaluator.rebuild(this._spike.shapeQuads, subclassQuads);

				const t3 = performance.now();

				setup.evaluator.compileAll();

				const t4 = performance.now();

				setup.layer.clear();
				await setup.layer.validateDocument(documentQuads);

				const t5 = performance.now();

				setup.layer.clear();
				await setup.layer.validateDocument(documentQuads);

				const t6 = performance.now();

				variant.subclassCount = subclassQuads.length;

				if (!isWarmup) {
					variant.readMs.add(t1 - t0);
					variant.hierarchyMs.add(t2 - t1);
					variant.rebuildMs.add(t3 - t2);
					variant.compileMs.add(t4 - t3);
					variant.firstMs.add(t5 - t4);
					variant.warmMs.add(t6 - t5);
				}
			}
		});

		const table = new MarkdownTable(['variant', 'subClassOf statements', 'read hierarchy median ms', 'layer target hierarchy median ms', 'rebuild median ms', 'rebuild p90 ms', 'compile all shapes median ms', 'first 50k validation after rebuild median ms', 'warm 50k validation median ms'], [1, 2, 3, 4, 5, 6, 7, 8]);

		for (const variant of variants) {
			table.addRow([variant.name, variant.subclassCount, variant.readMs.median, variant.hierarchyMs.median, variant.rebuildMs.median, variant.rebuildMs.p90, variant.compileMs.median, variant.firstMs.median, variant.warmMs.median]);
		}

		this._write(`## 4. Rebuild after a hierarchy change (workspace graph with the 200 files and the 50k document)\n\n${table.toString()}\n`);
	}

	/**
	 * Measures typical edits of one resource in the 50k-triple document with
	 * the whole workspace validated: the store gets the change, then each
	 * engine's layer updates its results (order alternating); the edit is undone
	 * afterwards. Finally a few edits are left applied and the incremental
	 * results are compared with a full validation by a new layer.
	 * @param document The 50k-triple document.
	 * @param contexts The documents of the workspace.
	 */
	private async _measureEdits(document: IDocumentContext, contexts: IDocumentContext[]): Promise<void> {
		const allContexts = [...contexts, document];
		const setups = new Map<EngineName, LayerSetup>();

		for (const engine of ENGINES) {
			setups.set(engine, await this._validateAll(engine, allContexts));
		}

		const generator = new ResourceEditGenerator(this._spike.bench.store, this._spike.getAssertedGraphs(document)[0], DOCUMENT_NAMESPACE, 3000);
		const samples = new Map(ENGINES.map(engine => [engine, new Map<string, { ms: DurationSamples; pairs: DurationSamples }>()]));

		await this._runRounds('edits', this._editRoundCount, async (isWarmup, round) => {
			const edit = generator.create(round);

			generator.apply(edit);

			for (const engine of this._order(ENGINES, round)) {
				const start = performance.now();
				const outcome = await setups.get(engine)!.layer.applyChange(edit.added, edit.removed);
				const elapsed = performance.now() - start;

				if (!isWarmup) {
					this._addEditSample(samples.get(engine)!, edit.kind, elapsed, outcome.validatedPairCount);
				}
			}

			const inverse = generator.invert(edit);

			generator.apply(inverse);

			for (const setup of setups.values()) {
				await setup.layer.applyChange(inverse.added, inverse.removed);
			}
		});

		const mismatches = await this._checkConsistency(generator, setups, allContexts);

		this._printEditTable(samples, mismatches);
	}

	/**
	 * Leaves one edit of each kind applied and compares each layer's results
	 * with a full validation by a new layer.
	 * @returns The number of differing results per engine.
	 */
	private async _checkConsistency(generator: ResourceEditGenerator, setups: Map<EngineName, LayerSetup>, contexts: IDocumentContext[]): Promise<Map<EngineName, string>> {
		const mismatches = new Map<EngineName, string>();

		for (let round = 1000; round < 1000 + ResourceEditGenerator.KINDS.length; round++) {
			const edit = generator.create(round);

			generator.apply(edit);

			for (const setup of setups.values()) {
				await setup.layer.applyChange(edit.added, edit.removed);
			}
		}

		for (const [engine, setup] of setups) {
			const fresh = await this._validateAll(engine, contexts);
			const incremental = this._toSortedKeys(setup.layer.getResults());
			const full = this._toSortedKeys(fresh.layer.getResults());
			const missing = [...full].filter(key => !incremental.has(key)).length;
			const extra = [...incremental].filter(key => !full.has(key)).length;

			mismatches.set(engine, `${missing} missing, ${extra} extra of ${full.size}`);
			fresh.layer.clear();
		}

		return mismatches;
	}

	/**
	 * Writes the table of the edits.
	 */
	private _printEditTable(samples: Map<EngineName, Map<string, { ms: DurationSamples; pairs: DurationSamples }>>, mismatches: Map<EngineName, string>): void {
		const table = new MarkdownTable(['engine', 'edit', 'edits', 'pairs validated (median)', 'median ms', 'p90 ms', 'max ms', 'criterion ≤ 20 ms (median)'], [2, 3, 4, 5, 6]);

		for (const [engine, byKind] of samples) {
			for (const [kind, sample] of byKind) {
				const criterion = kind === 'all' ? (sample.ms.median <= 20 ? 'pass' : 'fail') : '';

				table.addRow([engine, kind, sample.ms.count, sample.pairs.median, sample.ms.median, sample.ms.p90, sample.ms.maximum, criterion]);
			}
		}

		const consistency = [...mismatches].map(([engine, text]) => `- ${engine}: incremental vs. full validation after four edits left applied: ${text}`).join('\n');

		this._write(`## 5. Typical edit of one resource in the 50k document (whole workspace validated, presets 1.1.0)\n\n${table.toString()}\n${consistency}\n\n`);
	}

	/**
	 * Validates every document with a new layer.
	 */
	private async _validateAll(engine: EngineName, contexts: IDocumentContext[]): Promise<LayerSetup> {
		const setup = this._spike.createLayer(this._spike.createEvaluator(engine));

		for (const context of contexts) {
			await setup.layer.validateDocument(this._spike.getDocumentQuads(context));
		}

		return setup;
	}

	/**
	 * Loads every workspace file.
	 * @returns The contexts and the summed load time.
	 */
	private async _loadWorkspace(files: Map<string, string>): Promise<{ contexts: IDocumentContext[]; loadMs: number }> {
		const contexts: IDocumentContext[] = [];

		let loadMs = 0;

		for (const [uri, text] of files) {
			const loaded = await this._spike.loadDocument(uri, text);

			contexts.push(loaded.context);
			loadMs += loaded.loadMs;
		}

		return { contexts, loadMs };
	}

	/**
	 * Records the samples of one pass.
	 */
	private _addPassSample(sample: PassSamples, outcome: PassOutcome): void {
		sample.totalMs.add(outcome.totalMs);
		sample.setupMs.add(outcome.setupMs);
		sample.resolveMs.add(outcome.resolveMs);
		sample.pairCount = outcome.setup.layer.pairCount;
		sample.resultCount = outcome.setup.layer.resultCount;
		sample.patternCount = outcome.setup.layer.dependencies.patternCount;
		sample.recordCount = outcome.setup.layer.dependencies.recordCount;
		sample.patternShapes = outcome.setup.layer.dependencies.countPatternShapes();
	}

	/**
	 * Records the sample of one edit under its kind and under "all".
	 */
	private _addEditSample(byKind: Map<string, { ms: DurationSamples; pairs: DurationSamples }>, kind: string, ms: number, pairCount: number): void {
		for (const key of ['all', kind]) {
			let sample = byKind.get(key);

			if (!sample) {
				sample = { ms: new DurationSamples(), pairs: new DurationSamples() };
				byKind.set(key, sample);
			}

			sample.ms.add(ms);
			sample.pairs.add(pairCount);
		}
	}

	/**
	 * Creates empty pass samples.
	 */
	private _createPassSamples(): PassSamples {
		return { totalMs: new DurationSamples(), setupMs: new DurationSamples(), resolveMs: new DurationSamples(), pairCount: 0, resultCount: 0, patternCount: 0, recordCount: 0, patternShapes: new Map() };
	}

	/**
	 * Returns the results as a set of their JSON.
	 */
	private _toSortedKeys(results: CompactResult[]): Set<string> {
		return new Set(results.map(result => JSON.stringify(result)));
	}

	/**
	 * Rotates the order of variants by round, so that each runs first in turn.
	 */
	private _order<T>(variants: T[], round: number): T[] {
		const shift = round % variants.length;

		return [...variants.slice(shift), ...variants.slice(0, shift)];
	}

	/**
	 * Runs warm-up rounds and measured rounds.
	 */
	private async _runRounds(label: string, roundCount: number, body: (isWarmup: boolean, round: number) => Promise<void>): Promise<void> {
		for (let round = 0; round < this._warmupRoundCount + roundCount; round++) {
			await body(round < this._warmupRoundCount, round);

			process.stderr.write(`${label}: round ${round + 1}/${this._warmupRoundCount + roundCount}\n`);
		}
	}

	/**
	 * Returns the used heap in megabytes after pending tasks ran and forced
	 * garbage collections.
	 */
	private async _getCollectedHeapUsedMb(): Promise<number> {
		for (let index = 0; index < 3; index++) {
			await new Promise(resolve => setImmediate(resolve));

			global.gc?.();
		}

		return process.memoryUsage().heapUsed / 1024 ** 2;
	}

	/**
	 * Writes Markdown to stdout.
	 */
	private _write(text: string): void {
		process.stdout.write(text);
	}

	/**
	 * Reads an integer from an environment variable.
	 */
	private _readIntegerSetting(name: string, fallback: number): number {
		const value = Number.parseInt(process.env[name] ?? '', 10);

		return Number.isFinite(value) ? value : fallback;
	}
}

new EvaluatorSpikeTiming().run().catch(error => {
	process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
	process.exitCode = 1;
});
