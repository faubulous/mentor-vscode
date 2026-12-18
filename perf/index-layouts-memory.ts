import 'reflect-metadata';
import * as rdfjs from '@rdfjs/types';
import { setTimeout as sleep } from 'timers/promises';
import * as v8 from 'v8';
import { IndexLayoutVariant, selectIndexLayoutVariants } from './index-layout-variant';
import { IndexLayoutWorkspace } from './index-layout-workspace';

/**
 * Measures the heap one index layout of Mentor's store retains for the spike's
 * corpus (200 files and the 50k-triple document through the indexing pipeline,
 * framework vocabularies, presets). Runs one variant per process
 * (`PERF_VARIANTS=A`); meant for VS Code's Electron runtime
 * (`ELECTRON_RUN_AS_NODE=1 code --expose-gc`), whose pointer compression the
 * extension host has too. Memory is the heap used plus external memory after
 * forced GC; the store's share is that with the store loaded minus that after
 * its rdf-stores store is replaced by an empty one, everything else (document
 * contexts, corpus texts) still held. Prints one Markdown table row to stdout.
 *
 * Settings: `PERF_VARIANTS` (one name), `PERF_WORKSPACE_FILES` (200).
 */
export class IndexLayoutsMemory {
	private readonly _fileCount = Number.parseInt(process.env.PERF_WORKSPACE_FILES ?? '200', 10);

	/**
	 * Loads the corpus into a store of the selected variant and prints its heap figures.
	 */
	async run(): Promise<void> {
		const variants = selectIndexLayoutVariants();

		if (variants.length !== 1) {
			throw new Error('Select exactly one variant with PERF_VARIANTS; memory runs one variant per process.');
		}

		const variant = variants[0];
		const corpus = IndexLayoutWorkspace.generateCorpus(this._fileCount);
		const heapBeforeMb = await this._collectHeapMb();
		const workspace = new IndexLayoutWorkspace(variant);

		await workspace.load(corpus);

		const counts = this._countQuads(workspace);
		const heapLoadedMb = await this._collectHeapMb();

		this._replaceWithEmptyStore(workspace, variant);

		const heapWithoutStoreMb = await this._collectHeapMb();
		const storeMb = heapLoadedMb - heapWithoutStoreMb;
		const row = [
			variant.name,
			variant.description,
			counts.total,
			counts.inferred,
			counts.graphs,
			heapBeforeMb.toFixed(1),
			heapLoadedMb.toFixed(1),
			storeMb.toFixed(1),
			(storeMb / counts.total * 1e6).toFixed(1)
		];

		process.stdout.write(`| ${row.join(' | ')} |\n`);
		process.stderr.write(`${process.versions.electron ? `Electron ${process.versions.electron}` : 'Node'} ${process.versions.node}, V8 ${process.versions.v8}, heap limit ${(v8.getHeapStatistics().heap_size_limit / 1048576).toFixed(0)} MB\n`);

		this._keepAlive(workspace);
	}

	/**
	 * Counts the quads of the store: all of them, the inferred ones and the graphs.
	 */
	private _countQuads(workspace: IndexLayoutWorkspace): { total: number; inferred: number; graphs: number } {
		const store = workspace.store;
		const graphs = store.getGraphs();
		const inferred = graphs
			.filter(graphUri => store.isInferenceGraph(graphUri))
			.reduce((sum, graphUri) => sum + store.countQuads(null, null, null, IndexLayoutWorkspace.toGraphTerm(graphUri)), 0);

		return { total: store.size, inferred, graphs: graphs.length };
	}

	/**
	 * Replaces the loaded rdf-stores store with an empty one of the same layout,
	 * so that the next heap reading lacks exactly the store's indexes and dictionary.
	 */
	private _replaceWithEmptyStore(workspace: IndexLayoutWorkspace, variant: IndexLayoutVariant): void {
		const internals = workspace.store as unknown as { _store: unknown; _ds: rdfjs.DatasetCore };
		const empty = variant.createRdfStore();

		internals._store = empty;
		internals._ds = empty.asDataset();
	}

	/**
	 * Forces garbage collection until the heap settles and returns the heap used
	 * plus external memory in MB: sorted-block indexes keep their quads in
	 * Int32Arrays, whose backing stores `heapUsed` does not count (Electron
	 * reports them under `external` only, not `arrayBuffers`).
	 */
	private async _collectHeapMb(): Promise<number> {
		const collect = (globalThis as { gc?: () => void }).gc;

		if (!collect) {
			throw new Error('Run with --expose-gc.');
		}

		for (let pass = 0; pass < 4; pass++) {
			collect();
			await sleep(50);
		}

		const usage = process.memoryUsage();

		return (usage.heapUsed + usage.external) / 1048576;
	}

	/**
	 * Keeps the workspace reachable until after the last heap reading.
	 */
	private _keepAlive(workspace: IndexLayoutWorkspace): void {
		if (workspace.contexts.size < 0) {
			process.stderr.write('unreachable\n');
		}
	}
}

new IndexLayoutsMemory().run().catch(error => {
	process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
	process.exitCode = 1;
});
