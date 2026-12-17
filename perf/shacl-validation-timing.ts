import 'reflect-metadata';
import * as os from 'os';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { ShaclValidatorEngine } from '@src/services/validation/shacl-validator-engine';
import { DurationSamples } from './duration-samples';
import { MarkdownTable } from './markdown-table';
import { MemoryUsageObserver } from './memory-usage-observer';
import { DocumentValidationTiming, ShaclValidationBench, ShapeSet } from './shacl-validation-bench';

/**
 * A loaded document of a given size.
 */
interface SizedDocument {
	name: string;
	text: string;
	context: IDocumentContext;
	tripleCount: number;
}

/**
 * The samples of validating one document against one shape set.
 */
interface ValidationSamples {
	extractMs: DurationSamples;
	validateMs: DurationSamples;
	targetMs: DurationSamples;
	constraintMs: DurationSamples;
	focusNodeCount: number;
	resultCount: number;
}

/**
 * The samples of loading one document into the store.
 */
interface LoadSamples {
	coldParseAndLoadMs: DurationSamples;
	coldInferMs: DurationSamples;
	editParseAndLoadMs: DurationSamples;
	editInferMs: DurationSamples;
}

/**
 * Measures how long SHACL validation takes in Mentor today and writes the
 * results as Markdown tables to stdout; progress goes to stderr. Every section
 * warms up first and then runs its scenarios interleaved round by round
 * (A-B-C-A-B-C), so drift of the environment spreads over all scenarios.
 *
 * Bundle with esbuild and run with plain node (see perf/results/shacl-baseline.md):
 * `PERF_ROUNDS`, `PERF_WARMUP_ROUNDS`, `PERF_WORKSPACE_FILES`, `PERF_WORKSPACE_ROUNDS`
 * and `PERF_SHAPE_COUNTS` (comma-separated) override the defaults.
 */
export class ShaclValidationTiming {
	private readonly _bench = new ShaclValidationBench();

	private readonly _roundCount = this._readIntegerSetting('PERF_ROUNDS', 20);

	private readonly _warmupRoundCount = this._readIntegerSetting('PERF_WARMUP_ROUNDS', 3);

	private readonly _workspaceFileCount = this._readIntegerSetting('PERF_WORKSPACE_FILES', 200);

	private readonly _workspaceRoundCount = this._readIntegerSetting('PERF_WORKSPACE_ROUNDS', 20);

	private readonly _documentSizes = [1000, 10000, 50000];

	private readonly _syntheticShapeCounts = (process.env.PERF_SHAPE_COUNTS ?? '10,100,1000').split(',').map(Number);

	/**
	 * Runs every section of the timings.
	 */
	async run(): Promise<void> {
		this._printMachine();

		const shapeSets = this._bench.loadShapeSets(this._syntheticShapeCounts);
		const documents = await this._loadSizedDocuments();

		await this._measureCompile(shapeSets, documents[1]);
		await this._measureDocuments(shapeSets, documents);
		await this._measureWorkspace(shapeSets);
		await this._measureMemory(shapeSets, documents);
	}

	/**
	 * Writes the machine, the runtime and the settings of the run.
	 */
	private _printMachine(): void {
		const cpus = os.cpus();

		this._write('## Machine\n\n');
		this._write(`- CPU: ${cpus[0]?.model ?? 'unknown'} (${cpus.length} logical cores)\n`);
		this._write(`- Memory: ${Math.round(os.totalmem() / 1024 ** 3)} GB, OS: ${os.type()} ${os.release()}\n`);
		this._write(`- Node: ${process.version} (V8 ${process.versions.v8}), flags: ${process.execArgv.join(' ') || 'none'}\n`);
		this._write(`- Rounds: ${this._warmupRoundCount} warm-up + ${this._roundCount} measured; workspace: ${this._workspaceFileCount} files, ${this._workspaceRoundCount} rounds\n\n`);
	}

	/**
	 * Generates the documents of the sizes to measure, a third ontology, taxonomy
	 * and instance data each, and loads them into the store.
	 * @returns The loaded documents, smallest first.
	 */
	private async _loadSizedDocuments(): Promise<SizedDocument[]> {
		const documents: SizedDocument[] = [];

		for (const [index, size] of this._documentSizes.entries()) {
			const name = `${size / 1000}k`;
			const text = this._bench.corpusGenerator.generateDocument(size, 'mixed', 1000 + index);
			const { context } = await this._bench.loadDocument(`file:///perf/documents/document-${name}.ttl`, text);

			documents.push({ name, text, context, tripleCount: this._bench.countTriples(context) });
		}

		return documents;
	}

	/**
	 * Measures the compile time of a validator per shape set, each time with a
	 * new engine, i.e. an empty validator cache, and the first validation with
	 * the new validator, which pays for the parts shacl-engine compiles lazily.
	 * @param shapeSets The shape sets.
	 * @param document The document of the first validation.
	 */
	private async _measureCompile(shapeSets: ShapeSet[], document: SizedDocument): Promise<void> {
		const compileSamples = new Map(shapeSets.map(shapeSet => [shapeSet.name, new DurationSamples()]));
		const firstValidationSamples = new Map(shapeSets.map(shapeSet => [shapeSet.name, new DurationSamples()]));
		const processColdMs = new Map<string, number>();
		const shapeCounts = new Map<string, number>();

		await this._runRoundsAsync('compile', this._roundCount, async (isWarmup, round) => {
			for (const shapeSet of shapeSets) {
				const { engine, compileMs, shapeCount } = this._bench.compileEngine(shapeSet);
				const firstValidation = await this._bench.validateDocument(engine, shapeSet, document.context);

				shapeCounts.set(shapeSet.name, shapeCount);

				if (round === 0) {
					processColdMs.set(shapeSet.name, compileMs + firstValidation.validateMs);
				}

				if (!isWarmup) {
					compileSamples.get(shapeSet.name)!.add(compileMs);
					firstValidationSamples.get(shapeSet.name)!.add(firstValidation.validateMs);
				}
			}
		});

		const table = new MarkdownTable(['shape set', 'shapes compiled', 'compile median ms', 'compile p90 ms', `first validation of ${document.name} median ms`, `first validation of ${document.name} p90 ms`, 'compile + first validation, first time in process ms'], [1, 2, 3, 4, 5, 6]);

		for (const shapeSet of shapeSets) {
			const compile = compileSamples.get(shapeSet.name)!;
			const firstValidation = firstValidationSamples.get(shapeSet.name)!;

			table.addRow([shapeSet.name, shapeCounts.get(shapeSet.name) ?? 0, compile.median, compile.p90, firstValidation.median, firstValidation.p90, processColdMs.get(shapeSet.name) ?? Number.NaN]);
		}

		this._write('## 1. Validator compile time (new engine, empty cache)\n\n' + table.toString() + '\n');
	}

	/**
	 * Measures, per document size, a cold load and an edit reload into the store
	 * and the validation of the document against every shape set with a compiled
	 * validator, as after an edit today.
	 * @param shapeSets The shape sets.
	 * @param documents The loaded documents.
	 */
	private async _measureDocuments(shapeSets: ShapeSet[], documents: SizedDocument[]): Promise<void> {
		const engines = shapeSets.map(shapeSet => this._bench.compileEngine(shapeSet).engine);
		const validationSamples = new Map<string, ValidationSamples>();
		const loadSamples = new Map(documents.map(document => [document.name, this._createLoadSamples()]));

		await this._runRoundsAsync('documents', this._roundCount, async (isWarmup, round) => {
			for (const document of documents) {
				await this._sampleDocumentLoad(document, round, isWarmup ? undefined : loadSamples.get(document.name)!);

				for (const [index, shapeSet] of shapeSets.entries()) {
					const timing = await this._bench.validateDocument(engines[index], shapeSet, document.context);

					if (!isWarmup) {
						this._addValidationSample(validationSamples, `${shapeSet.name}|${document.name}`, timing);
					}
				}
			}
		});

		this._printDocumentTables(shapeSets, documents, validationSamples);
		this._printLoadTable(documents, loadSamples);
	}

	/**
	 * Loads a document cold into a new graph and unloads it, then reloads the
	 * document itself with a one-triple edit, and records both timings.
	 * @param document The document.
	 * @param round The number of the round, which makes every edit a change.
	 * @param samples The samples to record in, or undefined during warm-up.
	 */
	private async _sampleDocumentLoad(document: SizedDocument, round: number, samples: LoadSamples | undefined): Promise<void> {
		const cold = await this._bench.loadDocument(`file:///perf/documents/cold-${document.name}-${round}.ttl`, document.text);

		this._bench.unloadDocument(cold.context);

		const editedText = `${document.text}\n<urn:perf:edited> <urn:perf:round> "${round}" .\n`;
		const edit = await this._bench.reloadDocument(document.context, editedText);

		samples?.coldParseAndLoadMs.add(cold.timing.parseAndLoadMs);
		samples?.coldInferMs.add(cold.timing.inferMs);
		samples?.editParseAndLoadMs.add(edit.parseAndLoadMs);
		samples?.editInferMs.add(edit.inferMs);
	}

	/**
	 * Writes the tables of the document validations: the time per scenario and
	 * the split into target resolution and constraint checks.
	 * @param shapeSets The shape sets.
	 * @param documents The documents.
	 * @param samples The samples per scenario.
	 */
	private _printDocumentTables(shapeSets: ShapeSet[], documents: SizedDocument[], samples: Map<string, ValidationSamples>): void {
		const timeTable = new MarkdownTable(['shape set', 'document', 'triples', 'focus nodes', 'results', 'extract median ms', 'validate median ms', 'validate p90 ms'], [2, 3, 4, 5, 6, 7]);
		const splitTable = new MarkdownTable(['shape set', 'document', 'targets median ms', 'constraints + report median ms', 'target share'], [2, 3, 4]);

		for (const shapeSet of shapeSets) {
			for (const document of documents) {
				const sample = samples.get(`${shapeSet.name}|${document.name}`)!;
				const targetShare = sample.validateMs.median > 0 ? sample.targetMs.median / sample.validateMs.median : 0;

				timeTable.addRow([shapeSet.name, document.name, document.tripleCount, sample.focusNodeCount, sample.resultCount, sample.extractMs.median, sample.validateMs.median, sample.validateMs.p90]);
				splitTable.addRow([shapeSet.name, document.name, sample.targetMs.median, sample.constraintMs.median, `${Math.round(targetShare * 100)} %`]);
			}
		}

		this._write('## 2. Validation of one document (compiled validator reused)\n\n' + timeTable.toString() + '\n');
		this._write('## 5. Target resolution vs. constraint checks (per document)\n\n' + splitTable.toString() + '\n');
	}

	/**
	 * Writes the table of the load times of the documents.
	 * @param documents The documents.
	 * @param samples The load samples per document.
	 */
	private _printLoadTable(documents: SizedDocument[], samples: Map<string, LoadSamples>): void {
		const table = new MarkdownTable(['document', 'triples', 'cold parse+load median ms', 'cold infer median ms', 'edit parse+load median ms', 'edit infer median ms', 'edit reload p90 ms (parse+load+infer)'], [1, 2, 3, 4, 5, 6]);

		for (const document of documents) {
			const sample = samples.get(document.name)!;

			table.addRow([document.name, document.tripleCount, sample.coldParseAndLoadMs.median, sample.coldInferMs.median, sample.editParseAndLoadMs.median, sample.editInferMs.median, sample.editParseAndLoadMs.p90 + sample.editInferMs.p90]);
		}

		this._write('## 6. Loading the same documents into the store\n\n' + table.toString() + '\n');
	}

	/**
	 * Measures the whole workspace: per round the workspace is indexed into the
	 * store (parse, load, infer), every file is validated in turn against each
	 * shape set with its compiled validator, and the workspace is unloaded.
	 * @param shapeSets The shape sets.
	 */
	private async _measureWorkspace(shapeSets: ShapeSet[]): Promise<void> {
		const files = this._bench.corpusGenerator.generateWorkspace(this._workspaceFileCount);
		const engines = shapeSets.map(shapeSet => this._bench.compileEngine(shapeSet).engine);
		const loadSamples = { parseAndLoadMs: new DurationSamples(), inferMs: new DurationSamples() };
		const passSamples = new Map(shapeSets.map(shapeSet => [shapeSet.name, { totalMs: new DurationSamples(), targetMs: new DurationSamples(), largestFileMs: new DurationSamples(), resultCount: 0 }]));

		let tripleCount = 0;

		await this._runRoundsAsync('workspace', this._workspaceRoundCount, async isWarmup => {
			const { contexts, parseAndLoadMs, inferMs } = await this._loadWorkspace(files);

			tripleCount = contexts.reduce((sum, context) => sum + this._bench.countTriples(context), 0);

			if (!isWarmup) {
				loadSamples.parseAndLoadMs.add(parseAndLoadMs);
				loadSamples.inferMs.add(inferMs);
			}

			for (const [index, shapeSet] of shapeSets.entries()) {
				const timings = await this._validateWorkspace(engines[index], shapeSet, contexts);
				const sample = passSamples.get(shapeSet.name)!;

				if (!isWarmup) {
					sample.totalMs.add(timings.reduce((sum, timing) => sum + timing.extractMs + timing.validateMs, 0));
					sample.targetMs.add(timings.reduce((sum, timing) => sum + timing.targetMs, 0));
					sample.largestFileMs.add(Math.max(...timings.map(timing => timing.extractMs + timing.validateMs)));
					sample.resultCount = timings.reduce((sum, timing) => sum + timing.resultCount, 0);
				}
			}

			contexts.forEach(context => this._bench.unloadDocument(context));
		});

		const table = new MarkdownTable(['shape set', 'results', 'total median ms', 'total p90 ms', 'per file mean ms', 'slowest file median ms', 'target share'], [1, 2, 3, 4, 5, 6]);

		for (const shapeSet of shapeSets) {
			const sample = passSamples.get(shapeSet.name)!;
			const targetShare = sample.targetMs.median / sample.totalMs.median;

			table.addRow([shapeSet.name, sample.resultCount, sample.totalMs.median, sample.totalMs.p90, sample.totalMs.median / files.size, sample.largestFileMs.median, `${Math.round(targetShare * 100)} %`]);
		}

		table.addRow(['*indexing (parse+load)*', '', loadSamples.parseAndLoadMs.median, loadSamples.parseAndLoadMs.p90, loadSamples.parseAndLoadMs.median / files.size, '', '']);
		table.addRow(['*indexing (infer)*', '', loadSamples.inferMs.median, loadSamples.inferMs.p90, loadSamples.inferMs.median / files.size, '', '']);

		this._write(`## 3. Whole workspace (${files.size} files, ${tripleCount.toLocaleString('en-US')} triples, sequential, compiled validator reused)\n\n` + table.toString() + '\n');
	}

	/**
	 * Loads every file of a workspace into the store.
	 * @param files The files, URI to Turtle text.
	 * @returns The document contexts and the summed load timings.
	 */
	private async _loadWorkspace(files: Map<string, string>): Promise<{ contexts: IDocumentContext[]; parseAndLoadMs: number; inferMs: number }> {
		const contexts: IDocumentContext[] = [];

		let parseAndLoadMs = 0;
		let inferMs = 0;

		for (const [uri, text] of files) {
			const { context, timing } = await this._bench.loadDocument(uri, text);

			contexts.push(context);
			parseAndLoadMs += timing.parseAndLoadMs;
			inferMs += timing.inferMs;
		}

		return { contexts, parseAndLoadMs, inferMs };
	}

	/**
	 * Validates every document in turn with one engine.
	 * @param engine The engine with a compiled validator for the shape set.
	 * @param shapeSet The shape set.
	 * @param contexts The documents.
	 * @param afterEach Called after each document, e.g. to sample the heap.
	 * @returns The timing of each document.
	 */
	private async _validateWorkspace(engine: ShaclValidatorEngine, shapeSet: ShapeSet, contexts: IDocumentContext[], afterEach?: () => void): Promise<DocumentValidationTiming[]> {
		const timings: DocumentValidationTiming[] = [];

		for (const context of contexts) {
			timings.push(await this._bench.validateDocument(engine, shapeSet, context));

			afterEach?.();
		}

		return timings;
	}

	/**
	 * Measures the heap: the loaded workspace for scale, the retained size of a
	 * compiled validator, the allocation and retention of validating the largest
	 * document, and a workspace pass that keeps every result as the validation
	 * service does, with the peak heap sampled between files.
	 * @param shapeSets The shape sets.
	 * @param documents The documents.
	 */
	private async _measureMemory(shapeSets: ShapeSet[], documents: SizedDocument[]): Promise<void> {
		const observer = new MemoryUsageObserver();
		const files = this._bench.corpusGenerator.generateWorkspace(this._workspaceFileCount);
		const largest = documents[documents.length - 1];
		const table = new MarkdownTable(['phase', 'heap before MB', 'retained MB', 'allocated, not yet collected MB', 'peak above before MB'], [1, 2, 3, 4]);
		const keptResults: unknown[] = [];

		let contexts: IDocumentContext[] = [];

		const indexing = await observer.measure('index workspace', files.size, 0, async () => {
			contexts = (await this._loadWorkspace(files)).contexts;
		});

		table.addRow([`index workspace (${files.size} files, for scale)`, this._getCollectedHeapUsedMb() - indexing.retainedMb, indexing.retainedMb, indexing.unCollectedMb, '']);

		for (const shapeSet of shapeSets.slice(1)) {
			let engine: ShaclValidatorEngine | undefined;

			const heapBefore = this._getCollectedHeapUsedMb();
			const compile = await observer.measure(`compile ${shapeSet.name}`, 1, 0, () => {
				engine = this._bench.compileEngine(shapeSet).engine;
			});

			table.addRow([`compile validator: ${shapeSet.name}`, heapBefore, compile.retainedMb, compile.unCollectedMb, '']);

			const single = await observer.measure(`validate ${largest.name}`, 1, largest.tripleCount, async () => {
				keptResults.push(await engine!.validate(shapeSet.graphUris, this._bench.store.getDataset(largest.context.graphs, false)));
			});

			table.addRow([`validate ${largest.name} document: ${shapeSet.name}`, heapBefore + compile.retainedMb, single.retainedMb, single.unCollectedMb, '']);

			const passHeapBefore = this._getCollectedHeapUsedMb();

			let peakMb = passHeapBefore;

			const pass = await observer.measure(`workspace ${shapeSet.name}`, files.size, 0, async () => {
				for (const context of contexts) {
					keptResults.push(await engine!.validate(shapeSet.graphUris, this._bench.store.getDataset(context.graphs, false)));

					peakMb = Math.max(peakMb, this._getHeapUsedMb());
				}
			});

			table.addRow([`workspace pass, results kept: ${shapeSet.name}`, passHeapBefore, pass.retainedMb, pass.unCollectedMb, peakMb - passHeapBefore]);

			keptResults.length = 0;
			engine = undefined;
		}

		this._write('## 4. Memory (heap used, forced GC before and after each phase)\n\n' + table.toString() + '\n');
	}

	/**
	 * Runs warm-up rounds and measured rounds of asynchronous work.
	 * @param label The label of the progress output.
	 * @param roundCount The number of measured rounds.
	 * @param body The work of one round; told whether the round is a warm-up.
	 */
	private async _runRoundsAsync(label: string, roundCount: number, body: (isWarmup: boolean, round: number) => Promise<void>): Promise<void> {
		for (let round = 0; round < this._warmupRoundCount + roundCount; round++) {
			await body(round < this._warmupRoundCount, round);

			process.stderr.write(`${label}: round ${round + 1}/${this._warmupRoundCount + roundCount}\n`);
		}
	}

	/**
	 * Records the timing of one validation of a scenario.
	 * @param samples The samples per scenario.
	 * @param key The key of the scenario.
	 * @param timing The timing.
	 */
	private _addValidationSample(samples: Map<string, ValidationSamples>, key: string, timing: DocumentValidationTiming): void {
		let sample = samples.get(key);

		if (!sample) {
			sample = { extractMs: new DurationSamples(), validateMs: new DurationSamples(), targetMs: new DurationSamples(), constraintMs: new DurationSamples(), focusNodeCount: 0, resultCount: 0 };

			samples.set(key, sample);
		}

		sample.extractMs.add(timing.extractMs);
		sample.validateMs.add(timing.validateMs);
		sample.targetMs.add(timing.targetMs);
		sample.constraintMs.add(timing.validateMs - timing.targetMs);
		sample.focusNodeCount = timing.focusNodeCount;
		sample.resultCount = timing.resultCount;
	}

	/**
	 * Creates the empty load samples of a document.
	 */
	private _createLoadSamples(): LoadSamples {
		return { coldParseAndLoadMs: new DurationSamples(), coldInferMs: new DurationSamples(), editParseAndLoadMs: new DurationSamples(), editInferMs: new DurationSamples() };
	}

	/**
	 * Returns the used heap in megabytes after a forced garbage collection.
	 */
	private _getCollectedHeapUsedMb(): number {
		global.gc?.();

		return this._getHeapUsedMb();
	}

	/**
	 * Returns the used heap in megabytes.
	 */
	private _getHeapUsedMb(): number {
		return process.memoryUsage().heapUsed / 1024 ** 2;
	}

	/**
	 * Writes Markdown to stdout.
	 * @param text The text.
	 */
	private _write(text: string): void {
		process.stdout.write(text);
	}

	/**
	 * Reads an integer from an environment variable.
	 * @param name The name of the environment variable.
	 * @param fallback The value to use when the variable is not set or not a number.
	 * @returns The integer value.
	 */
	private _readIntegerSetting(name: string, fallback: number): number {
		const value = Number.parseInt(process.env[name] ?? '', 10);

		return Number.isFinite(value) ? value : fallback;
	}
}

new ShaclValidationTiming().run().catch(error => {
	process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
	process.exitCode = 1;
});
