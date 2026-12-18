import 'reflect-metadata';
import * as os from 'os';
import * as rdfjs from '@rdfjs/types';
import { DurationSamples } from './duration-samples';
import { IndexLayoutLookups, LookupPattern } from './index-layout-lookups';
import { IndexLayoutSparql, SparqlSourceKind } from './index-layout-sparql';
import { IndexLayoutVariant, selectIndexLayoutVariants } from './index-layout-variant';
import { IndexLayoutWorkspace, LARGE_DOCUMENT_URI, ReloadTiming } from './index-layout-workspace';
import { MarkdownTable } from './markdown-table';
import { ShaclEngineEvaluator } from './validation-layer/shacl-engine-evaluator';
import { UnionGraphIndex } from './validation-layer/union-graph-index';

const SECTIONS = new Set((process.env.PERF_SECTIONS ?? 'plans,load,insert,lookups,counts,restricted,sparql,targets,pass,reload').split(','));

/**
 * A long-lived workspace per variant, for the sections that read or edit a loaded store.
 */
interface LoadedVariant {
	variant: IndexLayoutVariant;
	workspace: IndexLayoutWorkspace;
}

/**
 * The samples of one reload: a file, a variant, and each step.
 */
interface ReloadSamples {
	removeMs: DurationSamples;
	addMs: DurationSamples;
	inferMs: DurationSamples;
	totalMs: DurationSamples;
}

/**
 * Compares rdf-stores index layouts of Mentor's store on the evaluator spike's
 * corpus: which index answers each pattern, loading the corpus, reads and
 * counts of all 16 patterns, unions over a set of graphs, counting, SPARQL
 * queries through Comunica, the spike's target
 * resolution and workspace pass (shacl-engine, per pair, recording on) through
 * the store, and reloading one file. Every section warms up and interleaves
 * the variants with the order rotating per round. Markdown goes to stdout,
 * progress to stderr.
 *
 * Settings: `PERF_SECTIONS` (plans, load, insert, lookups, counts, restricted, sparql,
 * targets, pass, reload), `PERF_VARIANTS` (all), `PERF_ROUNDS` (20),
 * `PERF_WARMUP_ROUNDS` (3), `PERF_WORKSPACE_FILES` (200), `PERF_LOOKUP_CASES`
 * (50), `PERF_FULL_SCAN_CASES` (2), `PERF_SPARQL_CASES` (10).
 */
export class IndexLayoutsTiming {
	private readonly _variants = selectIndexLayoutVariants();

	private readonly _roundCount = this._readIntegerSetting('PERF_ROUNDS', 20);

	private readonly _warmupRoundCount = this._readIntegerSetting('PERF_WARMUP_ROUNDS', 3);

	private readonly _fileCount = this._readIntegerSetting('PERF_WORKSPACE_FILES', 200);

	private readonly _caseCount = this._readIntegerSetting('PERF_LOOKUP_CASES', 50);

	private readonly _fullScanCaseCount = this._readIntegerSetting('PERF_FULL_SCAN_CASES', 2);

	private readonly _sparqlCaseCount = this._readIntegerSetting('PERF_SPARQL_CASES', 10);

	private readonly _corpus = IndexLayoutWorkspace.generateCorpus(this._fileCount);

	/**
	 * Runs the selected sections.
	 */
	async run(): Promise<void> {
		this._writeMachine();

		if (SECTIONS.has('plans')) {
			this._writePlans();
		}

		if (SECTIONS.has('load')) {
			await this._measureLoad();
		}

		const needsWorkspaces = ['insert', 'lookups', 'counts', 'restricted', 'sparql', 'targets', 'pass', 'reload'].some(section => SECTIONS.has(section));

		if (!needsWorkspaces) {
			return;
		}

		const loaded = await this._loadWorkspaces();

		if (SECTIONS.has('insert')) {
			this._measureInsert(loaded);
		}

		if (SECTIONS.has('lookups')) {
			this._measureLookups(loaded);
		}

		if (SECTIONS.has('counts')) {
			this._measureCounts(loaded);
		}

		if (SECTIONS.has('restricted')) {
			this._measureRestricted(loaded);
		}

		if (SECTIONS.has('sparql')) {
			await this._measureSparql(loaded);
		}

		if (SECTIONS.has('targets') || SECTIONS.has('pass')) {
			await this._measureValidation(loaded);
		}

		if (SECTIONS.has('reload')) {
			this._measureReload(loaded);
		}
	}

	/**
	 * Writes the runtime and machine.
	 */
	private _writeMachine(): void {
		const runtime = process.versions.electron ? `Electron ${process.versions.electron} (ELECTRON_RUN_AS_NODE)` : 'Node';

		this._write(`Runtime: ${runtime}, Node ${process.versions.node}, V8 ${process.versions.v8}, flags: ${process.execArgv.join(' ')}; `);
		this._write(`CPU: ${os.cpus()[0].model} (${os.cpus().length} logical), memory ${(os.totalmem() / 2 ** 30).toFixed(0)} GB; `);
		this._write(`rounds: ${this._warmupRoundCount} warm-up + ${this._roundCount} measured\n\n`);
	}

	/**
	 * Writes the index each variant picks per pattern and what it iterates before the last bound component.
	 */
	private _writePlans(): void {
		const table = new MarkdownTable(['pattern', ...this._variants.map(variant => `${variant.name}: ${variant.description}`)]);

		for (const bound of IndexLayoutVariant.getAllPatterns()) {
			table.addRow([IndexLayoutVariant.toPatternName(bound), ...this._variants.map(variant => {
				const plan = variant.getIndexPlan(bound);

				process.stderr.write(`plan ${variant.name} ${IndexLayoutVariant.toPatternName(bound)}: ${plan.order} (iterates ${plan.fannedOut || 'nothing'})\n`);

				return plan.fannedOut.length === 0 ? plan.order : `${plan.order}, iterates ${plan.fannedOut}`;
			})]);
		}

		this._write(`## Index per pattern (read from rdf-stores' best-index table of each store)\n\n${table.toString()}\n`);
	}

	/**
	 * Loads the whole corpus into a new store per run.
	 */
	private async _measureLoad(): Promise<void> {
		const samples = new Map(this._variants.map(variant => [variant.name, new DurationSamples()]));

		await this._interleave('load', async (variant, measured) => {
			this._collectGarbage();

			const workspace = new IndexLayoutWorkspace(variant);
			const elapsed = await workspace.load(this._corpus);

			workspace.release();

			if (measured) {
				samples.get(variant.name)!.add(elapsed);
			}
		});

		const table = new MarkdownTable(['variant', 'indexes', 'median ms', 'p90 ms', 'vs. A (median)'], [2, 3]);
		const baseline = samples.get('A')?.median ?? Number.NaN;

		for (const variant of this._variants) {
			const sample = samples.get(variant.name)!;

			table.addRow([variant.name, variant.description, sample.median, sample.p90, this._formatRatio(sample.median, baseline)]);
		}

		this._write(`## Load of the corpus (${this._corpus.size} files: parse, load, infer)\n\n${table.toString()}\n`);
	}

	/**
	 * Loads one workspace per variant and releases the parse results, which the store does not need.
	 */
	private async _loadWorkspaces(): Promise<LoadedVariant[]> {
		const loaded: LoadedVariant[] = [];

		for (const variant of this._variants) {
			const workspace = new IndexLayoutWorkspace(variant);

			await workspace.load(this._corpus);

			workspace.releaseDocumentContexts();

			loaded.push({ variant, workspace });
			process.stderr.write(`loaded ${variant.name}: ${workspace.store.size} quads\n`);
		}

		return loaded;
	}

	/**
	 * Inserts every quad of the loaded store into an empty rdf-stores store of
	 * each layout, once quad by quad (as Mentor adds them) and once batched per
	 * graph with `addQuads`, which only sorted blocks can merge as a batch.
	 */
	private _measureInsert(loaded: LoadedVariant[]): void {
		const byGraph = new Map<string, rdfjs.Quad[]>();

		for (const quad of loaded[0].workspace.store.matchQuads(null, null, null, null)) {
			const list = byGraph.get(quad.graph.value) ?? [];

			list.push(quad);
			byGraph.set(quad.graph.value, list);
		}

		const groups = [...byGraph.values()];
		const quadCount = groups.reduce((sum, group) => sum + group.length, 0);
		const samples = new Map<string, DurationSamples>();

		this._interleaveSync('insert', loaded, (entry, measured) => {
			for (const batched of [false, true]) {
				const store = entry.variant.createRdfStore();

				this._collectGarbage();

				const start = performance.now();

				for (const group of groups) {
					if (batched) {
						store.addQuads(group);
					} else {
						group.forEach(quad => store.addQuad(quad));
					}
				}

				this._addSample(samples, `${batched}|${entry.variant.name}`, measured, performance.now() - start);
			}
		});

		const table = new MarkdownTable(['variant', 'one by one, median / p90 ms', 'µs per quad', 'vs. A', 'addQuads per graph, median / p90 ms', 'µs per quad', 'vs. A'], [2, 5]);
		const baseline = (batched: boolean) => samples.get(`${batched}|A`)?.median ?? Number.NaN;

		for (const { variant } of loaded) {
			const cells = [false, true].flatMap(batched => {
				const sample = samples.get(`${batched}|${variant.name}`)!;

				return [this._formatSample(sample), sample.median * 1000 / quadCount, this._formatRatio(sample.median, baseline(batched))];
			});

			table.addRow([variant.name, ...cells]);
		}

		this._write(`## Insert of all ${quadCount.toLocaleString('en-US')} quads into an empty store (${groups.length} graphs; index maintenance and dictionary only)\n\n${table.toString()}\n`);
	}

	/**
	 * Reads and counts every pattern mask, with the graph unbound and bound.
	 */
	private _measureLookups(loaded: LoadedVariant[]): void {
		const lookups = this._createLookups(loaded[0].workspace);
		const reads = lookups.createMaskPatterns([...loaded[0].workspace.fileGraphs.values()], 'direct', this._fullScanCaseCount);
		const counts = reads.map(pattern => ({ ...pattern, name: `count ${pattern.name}`, mode: 'count' as const }));

		this._measurePatterns('lookups', loaded, reads, `## Reads of every pattern (${this._caseCount} cases per pattern and round, ${this._fullScanCaseCount} for (?,?,?,?); µs per lookup, median / p90, every result read)`);
		this._measurePatterns('countQuads', loaded, counts, `## countQuads of every pattern (same cases; µs, median / p90)`);
	}

	/**
	 * Reads unions restricted to a set of graphs: one unbound read filtered by graph vs. one read per graph.
	 */
	private _measureRestricted(loaded: LoadedVariant[]): void {
		const reference = loaded[0].workspace;
		const lookups = this._createLookups(reference);
		const workspaceGraph = this._toGraphSet(`the workspace graph (${reference.spike.workspaceGraphUris.size} graphs)`, [...reference.spike.workspaceGraphUris]);
		const allGraphs = reference.store.getGraphs();
		const everyGraph = this._toGraphSet(`every graph (${allGraphs.length} graphs)`, allGraphs);
		const patterns = [...lookups.createRestrictedPatterns(workspaceGraph), ...lookups.createRestrictedPatterns(everyGraph)];

		this._measurePatterns('restricted', loaded, patterns, `## Unions restricted to a set of graphs (${this._caseCount} cases; µs per lookup, median / p90)`);
	}

	/**
	 * Runs patterns interleaved over the variants and writes their table.
	 */
	private _measurePatterns(title: string, loaded: LoadedVariant[], patterns: LookupPattern[], heading: string): void {
		const samples = new Map<string, DurationSamples>();
		const resultCounts = new Map<string, number[]>();

		this._interleaveSync(title, loaded, (entry, measured) => {
			for (const pattern of patterns) {
				this._runPattern(entry, pattern, measured, samples, resultCounts);
			}
		});

		this._writeLookupTable(heading, patterns, samples, resultCounts);
	}

	/**
	 * Creates the lookup sampler over the asserted statements of every file.
	 */
	private _createLookups(reference: IndexLayoutWorkspace): IndexLayoutLookups {
		const quads = [...reference.fileGraphs.keys()].flatMap(uri => reference.getFileQuads(uri));

		return new IndexLayoutLookups(quads, this._caseCount);
	}

	/**
	 * Runs Comunica queries over the union, with Mentor's source and with counts.
	 */
	private async _measureSparql(loaded: LoadedVariant[]): Promise<void> {
		const lookups = new IndexLayoutLookups([...loaded[0].workspace.fileGraphs.keys()].flatMap(uri => loaded[0].workspace.getFileQuads(uri)), this._sparqlCaseCount);
		const queries: [string, string[]][] = [
			['incoming links: SELECT ?s ?p WHERE { ?s ?p <iri> }', lookups.sampleObjectIris().map(iri => IndexLayoutSparql.createIncomingLinksQuery(iri))],
			['instances and their incoming links: SELECT * WHERE { ?x a <C> . ?s ?p ?x } LIMIT 1000', lookups.sampleClasses().map(classTerm => IndexLayoutSparql.createInstanceLinksQuery(classTerm))]
		];
		const sparql = new IndexLayoutSparql();
		const kinds: SparqlSourceKind[] = ['mentor', 'with-count'];
		const samples = new Map<string, DurationSamples>();
		const resultCounts = new Map<string, number[]>();

		await this._rotate('sparql', loaded.length, async (index, measured) => {
			for (const [name, texts] of queries) {
				for (const kind of kinds) {
					const counts: number[] = [];

					for (const text of texts) {
						const start = performance.now();

						counts.push(await sparql.run(loaded[index].workspace.store, text, kind));
						this._addSample(samples, `${name}|${kind}|${loaded[index].variant.name}`, measured, performance.now() - start);
					}

					resultCounts.set(`${name}|${kind}`, counts);
				}
			}
		});

		const table = new MarkdownTable(['query', 'source', 'results (median)', ...this._variants.map(variant => `${variant.name} ms`)], [2]);

		for (const [name] of queries) {
			for (const kind of kinds) {
				const counts = new DurationSamples();

				resultCounts.get(`${name}|${kind}`)!.forEach(count => counts.add(count));
				table.addRow([name, kind === 'mentor' ? 'asSource() (match only, as Mentor)' : 'asSource() + countQuads', counts.median, ...this._variants.map(variant => this._formatSample(samples.get(`${name}|${kind}|${variant.name}`)!))]);
			}
		}

		this._write(`## SPARQL through Comunica over the union (${this._sparqlCaseCount} queries per row and round; ms per query, median / p90)\n\n${table.toString()}\n`);
	}

	/**
	 * Runs every case of a pattern against one variant, timing each lookup.
	 */
	private _runPattern(entry: LoadedVariant, pattern: LookupPattern, measured: boolean, samples: Map<string, DurationSamples>, resultCounts: Map<string, number[]>): void {
		const key = `${pattern.name}|${entry.variant.name}`;
		const sample = samples.get(key) ?? new DurationSamples();
		const counts: number[] = [];

		samples.set(key, sample);

		for (const item of pattern.cases) {
			const start = performance.now();
			const count = IndexLayoutLookups.run(entry.workspace.store, pattern, item);
			const elapsed = performance.now() - start;

			if (measured) {
				sample.add(elapsed * 1000);
			}

			counts.push(count);
		}

		const previous = resultCounts.get(pattern.name);

		if (previous && previous.some((count, index) => count !== counts[index])) {
			throw new Error(`Variant ${entry.variant.name} returned other results for ${pattern.name}.`);
		}

		resultCounts.set(pattern.name, counts);
	}

	/**
	 * Writes the lookup table: median / p90 in µs per variant.
	 */
	private _writeLookupTable(heading: string, patterns: LookupPattern[], samples: Map<string, DurationSamples>, resultCounts: Map<string, number[]>): void {
		const table = new MarkdownTable(['pattern', 'results (median)', ...this._variants.map(variant => `${variant.name} µs`)], [1]);

		for (const pattern of patterns) {
			const counts = new DurationSamples();

			resultCounts.get(pattern.name)!.forEach(count => counts.add(count));
			table.addRow([pattern.name, counts.median, ...this._variants.map(variant => {
				const sample = samples.get(`${pattern.name}|${variant.name}`)!;

				return `${MarkdownTable.formatNumber(sample.median)} / ${MarkdownTable.formatNumber(sample.p90)}`;
			})]);
		}

		this._write(`${heading}\n\n${table.toString()}\n`);
	}

	/**
	 * Counts quads with the graph unbound and per graph of the workspace graph.
	 */
	private _measureCounts(loaded: LoadedVariant[]): void {
		const reference = loaded[0].workspace;
		const workspaceGraphTerms = [...reference.spike.workspaceGraphUris].map(uri => IndexLayoutWorkspace.toGraphTerm(uri));
		const rdfType = reference.store.dataFactory.namedNode('http://www.w3.org/1999/02/22-rdf-syntax-ns#type');
		const counts: [string, (entry: LoadedVariant) => number][] = [
			['store.size', entry => entry.workspace.store.size],
			['countQuads(?,?,?,?)', entry => entry.workspace.store.countQuads(null, null, null, null)],
			['countQuads(?,rdf:type,?,?)', entry => entry.workspace.store.countQuads(null, rdfType, null, null)],
			[`sum of countQuads(?,?,?,g) over the workspace graph (${workspaceGraphTerms.length} graphs, the view's size)`, entry => workspaceGraphTerms.reduce((sum, graph) => sum + entry.workspace.store.countQuads(null, null, null, graph), 0)]
		];
		const samples = new Map<string, DurationSamples>();
		const values = new Map<string, number>();

		this._interleaveSync('counts', loaded, (entry, measured) => {
			for (const [name, count] of counts) {
				const start = performance.now();
				const value = count(entry);
				const elapsed = performance.now() - start;

				this._addSample(samples, `${name}|${entry.variant.name}`, measured, elapsed * 1000);
				values.set(name, value);
			}
		});

		const table = new MarkdownTable(['count', 'value', ...this._variants.map(variant => `${variant.name} µs`)], [1]);

		for (const [name] of counts) {
			table.addRow([name, values.get(name)!, ...this._variants.map(variant => this._formatSample(samples.get(`${name}|${variant.name}`)!))]);
		}

		this._write(`## Counting (µs, median / p90)\n\n${table.toString()}\n`);
	}

	/**
	 * Measures the spike's target resolution and workspace pass through each
	 * variant's store, with the spike's graph-free union index as the reference.
	 */
	private async _measureValidation(loaded: LoadedVariant[]): Promise<void> {
		const reference = loaded[0].workspace;
		const fileUris = reference.getWorkspaceFileUris();
		const documentQuads = fileUris.map(uri => reference.getFileQuads(uri));
		const union = UnionGraphIndex.build(reference.spike.workspaceGraph);
		const sources: [string, LoadedVariant, rdfjs.DatasetCore][] = [
			...loaded.map(entry => [entry.variant.name, entry, entry.workspace.spike.workspaceGraph] as [string, LoadedVariant, rdfjs.DatasetCore]),
			['union index (spike reference)', loaded[0], union]
		];

		if (SECTIONS.has('targets')) {
			await this._measureTargets(sources, documentQuads);
		}

		if (SECTIONS.has('pass')) {
			await this._measurePass(sources, documentQuads);
		}
	}

	/**
	 * Resolves the targets of every workspace file, per file, through each source.
	 */
	private async _measureTargets(sources: [string, LoadedVariant, rdfjs.DatasetCore][], documentQuads: rdfjs.Quad[][]): Promise<void> {
		const resolvers = sources.map(([, entry, data]) => entry.workspace.spike.createLayer(new ShaclEngineEvaluator(), false, data).resolver);
		const samples = new Map<string, DurationSamples>();
		const pairs = new Map<string, number>();

		await this._interleaveSources('target resolution', sources, async (index, measured) => {
			const [name, , data] = sources[index];
			const start = performance.now();
			const count = documentQuads.reduce((sum, quads) => sum + resolvers[index].resolveDocument(data, quads).length, 0);

			this._addSample(samples, name, measured, performance.now() - start);
			pairs.set(name, count);
		});

		this._writeSourceTable(`## Target resolution, per file, ${documentQuads.length} files (ms)`, sources, samples, pairs, 'pairs');
	}

	/**
	 * Runs the spike's workspace pass: shacl-engine per (shape, focus node), recording on, built per run;
	 * the files' statements are read from the store beforehand, not in the measured time.
	 */
	private async _measurePass(sources: [string, LoadedVariant, rdfjs.DatasetCore][], documentQuads: rdfjs.Quad[][]): Promise<void> {
		const evaluator = new ShaclEngineEvaluator();
		const samples = new Map<string, DurationSamples>();
		const results = new Map<string, number>();

		await this._interleaveSources('workspace pass', sources, async (index, measured) => {
			const [name, entry, data] = sources[index];
			const start = performance.now();
			const setup = entry.workspace.spike.createLayer(evaluator, true, data);

			for (const quads of documentQuads) {
				await setup.layer.validateDocument(quads);
			}

			this._addSample(samples, name, measured, performance.now() - start);
			results.set(name, setup.layer.resultCount);
		});

		this._writeSourceTable(`## Workspace pass, ${documentQuads.length} files (shacl-engine per pair, recording on, engine built per run; ms)`, sources, samples, results, 'results');
	}

	/**
	 * Reloads a small, a medium and the 50k file per variant.
	 */
	private _measureReload(loaded: LoadedVariant[]): void {
		const files = this._selectReloadFiles(loaded[0].workspace);
		const quadsByVariant = loaded.map(entry => files.map(file => entry.workspace.getFileQuads(file.uri)));
		const samples = new Map<string, ReloadSamples>();

		this._interleaveSync('reload', loaded, (entry, measured) => {
			const variantIndex = loaded.indexOf(entry);

			files.forEach((file, fileIndex) => {
				const timing = entry.workspace.reloadFile(file.uri, quadsByVariant[variantIndex][fileIndex]);

				if (measured) {
					this._addReloadSample(samples, `${file.uri}|${entry.variant.name}`, timing);
				}
			});
		});

		const table = new MarkdownTable(['file', 'variant', 'remove ms', 'add ms', 'infer ms', 'total ms (median / p90)', 'remove µs per quad', 'add µs per quad'], [2, 3, 4, 6, 7]);

		for (const file of files) {
			for (const variant of this._variants) {
				const sample = samples.get(`${file.uri}|${variant.name}`)!;

				table.addRow([`${file.label} (${file.asserted} + ${file.inferred} inferred)`, variant.name, sample.removeMs.median, sample.addMs.median, sample.inferMs.median, this._formatSample(sample.totalMs), sample.removeMs.median * 1000 / (file.asserted + file.inferred), sample.addMs.median * 1000 / file.asserted]);
			}
		}

		this._write(`## Reload of one file (remove graph + inference graph, add asserted quads one by one, infer; no parsing)\n\n${table.toString()}\n`);
	}

	/**
	 * Picks the workspace files closest to 1k and 10k asserted statements, and the 50k document.
	 */
	private _selectReloadFiles(workspace: IndexLayoutWorkspace): { uri: string; label: string; asserted: number; inferred: number }[] {
		const sizes = workspace.getWorkspaceFileUris().map(uri => ({ uri, size: workspace.getFileQuads(uri).length }));
		const closest = (target: number) => sizes.reduce((best, item) => Math.abs(item.size - target) < Math.abs(best.size - target) ? item : best).uri;
		const describe = (uri: string, label: string) => {
			const inferred = workspace.countInferredQuads(uri);

			return { uri, label: `${label} ${uri.split('/').pop()}`, asserted: workspace.getFileQuads(uri).length, inferred };
		};

		return [describe(closest(1000), 'small'), describe(closest(10000), 'medium'), describe(LARGE_DOCUMENT_URI, 'large')];
	}

	/**
	 * Adds the steps of a reload to its samples.
	 */
	private _addReloadSample(samples: Map<string, ReloadSamples>, key: string, timing: ReloadTiming): void {
		let sample = samples.get(key);

		if (!sample) {
			sample = { removeMs: new DurationSamples(), addMs: new DurationSamples(), inferMs: new DurationSamples(), totalMs: new DurationSamples() };
			samples.set(key, sample);
		}

		sample.removeMs.add(timing.removeMs);
		sample.addMs.add(timing.addMs);
		sample.inferMs.add(timing.inferMs);
		sample.totalMs.add(timing.removeMs + timing.addMs + timing.inferMs);
	}

	/**
	 * Writes a table of one sample per source with a count column.
	 */
	private _writeSourceTable(title: string, sources: [string, LoadedVariant, rdfjs.DatasetCore][], samples: Map<string, DurationSamples>, counts: Map<string, number>, countName: string): void {
		const table = new MarkdownTable(['data', countName, 'median ms', 'p90 ms', 'vs. A (median)'], [1, 2, 3]);
		const baseline = samples.get('A')?.median ?? Number.NaN;

		for (const [name] of sources) {
			const sample = samples.get(name)!;

			table.addRow([name, counts.get(name)!, sample.median, sample.p90, this._formatRatio(sample.median, baseline)]);
		}

		this._write(`${title}\n\n${table.toString()}\n`);
	}

	/**
	 * Runs a measurement per variant and round, variants rotating per round.
	 */
	private async _interleave(title: string, measure: (variant: IndexLayoutVariant, measured: boolean) => Promise<void>): Promise<void> {
		await this._rotate(title, this._variants.length, async (index, measured) => measure(this._variants[index], measured));
	}

	/**
	 * Runs a synchronous measurement per loaded variant and round, variants rotating per round.
	 */
	private _interleaveSync(title: string, loaded: LoadedVariant[], measure: (entry: LoadedVariant, measured: boolean) => void): void {
		const roundTotal = this._warmupRoundCount + this._roundCount;

		for (let round = 0; round < roundTotal; round++) {
			for (const index of this._rotation(loaded.length, round)) {
				measure(loaded[index], round >= this._warmupRoundCount);
			}

			process.stderr.write(`${title}: round ${round + 1}/${roundTotal}\n`);
		}
	}

	/**
	 * Runs a measurement per source and round, sources rotating per round.
	 */
	private async _interleaveSources(title: string, sources: unknown[], measure: (index: number, measured: boolean) => Promise<void>): Promise<void> {
		await this._rotate(title, sources.length, measure);
	}

	/**
	 * Runs warm-up and measured rounds over a number of items, the order rotating per round.
	 */
	private async _rotate(title: string, itemCount: number, measure: (index: number, measured: boolean) => Promise<void>): Promise<void> {
		const roundTotal = this._warmupRoundCount + this._roundCount;

		for (let round = 0; round < roundTotal; round++) {
			for (const index of this._rotation(itemCount, round)) {
				await measure(index, round >= this._warmupRoundCount);
			}

			process.stderr.write(`${title}: round ${round + 1}/${roundTotal}\n`);
		}
	}

	/**
	 * Returns the item indexes of a round, shifted by the round.
	 */
	private _rotation(itemCount: number, round: number): number[] {
		return Array.from({ length: itemCount }, (_, offset) => (offset + round) % itemCount);
	}

	/**
	 * Creates a graph set from URIs.
	 */
	private _toGraphSet(name: string, uris: string[]) {
		return { name, uris: new Set(uris), terms: uris.map(uri => IndexLayoutWorkspace.toGraphTerm(uri)) };
	}

	/**
	 * Adds a measured value to the samples under a key.
	 */
	private _addSample(samples: Map<string, DurationSamples>, key: string, measured: boolean, value: number): void {
		const sample = samples.get(key) ?? new DurationSamples();

		samples.set(key, sample);

		if (measured) {
			sample.add(value);
		}
	}

	/**
	 * Formats a sample as median / p90.
	 */
	private _formatSample(sample: DurationSamples): string {
		return `${MarkdownTable.formatNumber(sample.median)} / ${MarkdownTable.formatNumber(sample.p90)}`;
	}

	/**
	 * Formats a value relative to a baseline, e.g. `0.21×`.
	 */
	private _formatRatio(value: number, baseline: number): string {
		return Number.isFinite(baseline) ? `${(value / baseline).toFixed(2)}×` : '';
	}

	/**
	 * Forces garbage collection when exposed, outside the measured time.
	 */
	private _collectGarbage(): void {
		(globalThis as { gc?: () => void }).gc?.();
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

new IndexLayoutsTiming().run().catch(error => {
	process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
	process.exitCode = 1;
});
