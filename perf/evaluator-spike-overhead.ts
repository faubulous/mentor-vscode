import 'reflect-metadata';
import * as rdfjs from '@rdfjs/types';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { DurationSamples } from './duration-samples';
import { EvaluatorSpikeBench } from './evaluator-spike-bench';
import { MarkdownTable } from './markdown-table';
import { ShaclEngineEvaluator } from './validation-layer/shacl-engine-evaluator';
import { ShapeEvaluator } from './validation-layer/shape-evaluator';
import { TargetPair, TargetResolver } from './validation-layer/target-resolver';
import { TermKey } from './validation-layer/term-key';
import { UnionGraphIndex } from './validation-layer/union-graph-index';

/**
 * A measured variant: a name and a run that returns what it found.
 */
interface Variant {
	name: string;
	run: () => Promise<VariantCounts>;
	samples: DurationSamples;
	counts: VariantCounts;
}

/**
 * The numbers a variant run found.
 */
interface VariantCounts {
	pairCount: number;
	resultCount: number;
}

/**
 * Splits the cost of the validation layer prototype into its parts, for the
 * 50k-triple document and the 200-file workspace with the presets 1.1.0:
 * reading the workspace graph from Mentor's store (graph-first indexes) vs. a
 * graph-free union index, one engine call per (shape, focus node) vs. one call
 * per shape, recording, compaction, target resolution per file vs. once, and
 * the lower bound of shacl-engine validating the whole workspace graph in one
 * call (its own target resolution, which also finds the framework
 * vocabularies' resources). "Targets once" resolves over the statements of all
 * documents in one call instead of one call per document. Variants run interleaved, order rotating per round. Markdown goes to
 * stdout, progress to stderr.
 *
 * Settings: `PERF_ROUNDS` (20), `PERF_WARMUP_ROUNDS` (3), `PERF_WORKSPACE_FILES` (200).
 */
export class EvaluatorSpikeOverhead {
	private readonly _spike = new EvaluatorSpikeBench();

	private readonly _roundCount = this._readIntegerSetting('PERF_ROUNDS', 20);

	private readonly _warmupRoundCount = this._readIntegerSetting('PERF_WARMUP_ROUNDS', 3);

	private readonly _workspaceFileCount = this._readIntegerSetting('PERF_WORKSPACE_FILES', 200);

	/**
	 * Runs both sections.
	 */
	async run(): Promise<void> {
		await this._spike.loadFrameworkAndShapes();

		const generator = this._spike.bench.corpusGenerator;
		const document = (await this._spike.loadDocument('file:///perf/documents/document-50k.ttl', generator.generateDocument(50000, 'mixed', 1002))).context;
		const contexts: IDocumentContext[] = [];

		for (const [uri, text] of generator.generateWorkspace(this._workspaceFileCount)) {
			contexts.push((await this._spike.loadDocument(uri, text)).context);
		}

		const buildStart = performance.now();
		const union = UnionGraphIndex.build(this._spike.workspaceGraph);

		this._write(`## Overhead breakdown (shacl-engine unless named; graph-free union index of ${union.size.toLocaleString('en-US')} triples built once in ${(performance.now() - buildStart).toFixed(0)} ms)\n\n`);

		await this._measure('A. The 50k document', this._createDocumentVariants(document, union));
		await this._measure(`B. The workspace pass (${contexts.length} files)`, this._createWorkspaceVariants(contexts, union));
	}

	/**
	 * Creates the variants of validating the 50k document.
	 */
	private _createDocumentVariants(document: IDocumentContext, union: UnionGraphIndex): Variant[] {
		const quads = this._spike.getDocumentQuads(document);
		const documentGraph = this._spike.bench.store.getDataset(this._spike.getAssertedGraphs(document), false);
		const store = this._spike.workspaceGraph;
		const alone = this._spike.createLayer(new ShaclEngineEvaluator(), false);
		const layers = {
			storeRecording: this._spike.createLayer(new ShaclEngineEvaluator(), true),
			unionRecording: this._spike.createLayer(new ShaclEngineEvaluator(), true, union),
			unionPlain: this._spike.createLayer(new ShaclEngineEvaluator(), false, union),
			rvsUnion: this._spike.createLayer(this._spike.createEvaluator('rdf-validate-shacl'), true, union)
		};
		const batched = this._spike.createLayer(new ShaclEngineEvaluator(), false, union);
		const batchedRaw = this._spike.createLayer(new ShaclEngineEvaluator(false), false, union);
		const perPair = async (setup: typeof alone) => {
			setup.layer.clear();
			await setup.layer.validateDocument(quads);

			return { pairCount: setup.layer.pairCount, resultCount: setup.layer.resultCount };
		};

		return this._toVariants([
			['engine alone on the document graph (today, reference)', async () => ({ pairCount: Number.NaN, resultCount: await alone.evaluator.validateGraph(documentGraph) })],
			['layer, per pair, store view, recording on', () => perPair(layers.storeRecording)],
			['layer, per pair, union index, recording on', () => perPair(layers.unionRecording)],
			['layer, per pair, union index, recording off', () => perPair(layers.unionPlain)],
			['layer, one call per shape, union index', () => this._validateBatched(batched.evaluator, batched.resolver, union, [quads])],
			['layer, one call per shape, union index, no compaction', () => this._validateBatched(batchedRaw.evaluator, batchedRaw.resolver, union, [quads])],
			['target resolution only, store view', async () => ({ pairCount: layers.storeRecording.resolver.resolveDocument(store, quads).length, resultCount: Number.NaN })],
			['target resolution only, union index', async () => ({ pairCount: layers.unionPlain.resolver.resolveDocument(union, quads).length, resultCount: Number.NaN })],
			['rdf-validate-shacl: layer, per pair, union index, recording on', () => perPair(layers.rvsUnion)]
		]);
	}

	/**
	 * Creates the variants of the workspace pass; each builds its engine with the hierarchy.
	 */
	private _createWorkspaceVariants(contexts: IDocumentContext[], union: UnionGraphIndex): Variant[] {
		const evaluator = new ShaclEngineEvaluator();
		const documentQuads = () => contexts.map(context => this._spike.getDocumentQuads(context));
		const perPair = async (data?: rdfjs.DatasetCore) => {
			const setup = this._spike.createLayer(evaluator, true, data);

			for (const context of contexts) {
				await setup.layer.validateDocument(this._spike.getDocumentQuads(context));
			}

			return { pairCount: setup.layer.pairCount, resultCount: setup.layer.resultCount };
		};
		const batched = async (resolveOnce: boolean) => {
			const setup = this._spike.createLayer(evaluator, false, union);

			const perDocument = documentQuads();

			return this._validateBatched(setup.evaluator, setup.resolver, union, resolveOnce ? [perDocument.flat()] : perDocument);
		};
		const engineAlone = async (data: rdfjs.DatasetCore) => {
			const setup = this._spike.createLayer(evaluator, false, data);

			return { pairCount: Number.NaN, resultCount: await setup.evaluator.validateGraph(data) };
		};
		const resolver = this._spike.createLayer(new ShaclEngineEvaluator(), false, union).resolver;
		const resolveOnly = async (sources: () => Iterable<rdfjs.Quad>[]) => ({ pairCount: sources().reduce((sum, quads) => sum + resolver.resolveDocument(union, quads).length, 0), resultCount: Number.NaN });

		return this._toVariants([
			['layer, per pair, store view, recording on (section 1)', () => perPair()],
			['layer, per pair, union index, recording on', () => perPair(union)],
			['layer, one call per shape, union index, targets per file', () => batched(false)],
			['layer, one call per shape, union index, targets once', () => batched(true)],
			['engine alone, one call on the union index (lower bound)', () => engineAlone(union)],
			['engine alone, one call on the store view', () => engineAlone(this._spike.workspaceGraph)],
			['target resolution only, per file, union index', () => resolveOnly(documentQuads)],
			['target resolution only, once, union index', () => resolveOnly(() => [documentQuads().flat()])]
		]);
	}

	/**
	 * Resolves targets and validates the focus nodes of each shape in one call per shape.
	 * @param evaluator The engine, built.
	 * @param resolver The target resolution.
	 * @param data The data graph.
	 * @param sources The statements to resolve targets in, per document or once.
	 * @returns The numbers of pairs and results.
	 */
	private async _validateBatched(evaluator: ShapeEvaluator, resolver: TargetResolver, data: rdfjs.DatasetCore, sources: Iterable<rdfjs.Quad>[]): Promise<VariantCounts> {
		const focusNodes = new Map<number, Map<string, rdfjs.Term>>();

		for (const quads of sources) {
			this._groupByShape(resolver.resolveDocument(data, quads), focusNodes);
		}

		let pairCount = 0;
		let resultCount = 0;

		for (const [shapeIndex, nodes] of focusNodes) {
			pairCount += nodes.size;
			resultCount += (await evaluator.validateMany(data, [...nodes.values()], resolver.shapes[shapeIndex].term)).length;
		}

		return { pairCount, resultCount };
	}

	/**
	 * Adds pairs to the focus nodes per shape, each once.
	 */
	private _groupByShape(pairs: TargetPair[], focusNodes: Map<number, Map<string, rdfjs.Term>>): void {
		for (const pair of pairs) {
			let nodes = focusNodes.get(pair.shapeIndex);

			if (!nodes) {
				nodes = new Map();
				focusNodes.set(pair.shapeIndex, nodes);
			}

			nodes.set(TermKey.of(pair.focusNode), pair.focusNode);
		}
	}

	/**
	 * Runs the variants interleaved, order rotating per round, and writes a table.
	 */
	private async _measure(title: string, variants: Variant[]): Promise<void> {
		for (let round = 0; round < this._warmupRoundCount + this._roundCount; round++) {
			const shift = round % variants.length;

			for (const variant of [...variants.slice(shift), ...variants.slice(0, shift)]) {
				const start = performance.now();

				variant.counts = await variant.run();

				if (round >= this._warmupRoundCount) {
					variant.samples.add(performance.now() - start);
				}
			}

			process.stderr.write(`${title}: round ${round + 1}/${this._warmupRoundCount + this._roundCount}\n`);
		}

		const table = new MarkdownTable(['variant', 'pairs', 'results', 'median ms', 'p90 ms'], [1, 2, 3, 4]);
		const blank = (value: number) => Number.isNaN(value) ? '' : value;

		for (const variant of variants) {
			table.addRow([variant.name, blank(variant.counts.pairCount), blank(variant.counts.resultCount), variant.samples.median, variant.samples.p90]);
		}

		this._write(`### ${title}\n\n${table.toString()}\n`);
	}

	/**
	 * Turns named runs into variants.
	 */
	private _toVariants(runs: [string, () => Promise<VariantCounts>][]): Variant[] {
		return runs.map(([name, run]) => ({ name, run, samples: new DurationSamples(), counts: { pairCount: Number.NaN, resultCount: Number.NaN } }));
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

new EvaluatorSpikeOverhead().run().catch(error => {
	process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
	process.exitCode = 1;
});
