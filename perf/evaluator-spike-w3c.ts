import * as rdfjs from '@rdfjs/types';
import env from '@zazuko/env';
import { RdfValidateShaclEvaluator } from './validation-layer/rdf-validate-shacl-evaluator';
import { RecordingDataset } from './validation-layer/recording-dataset';
import { ShaclEngineEvaluator } from './validation-layer/shacl-engine-evaluator';
import { ShapeEvaluator } from './validation-layer/shape-evaluator';
import { TargetResolver } from './validation-layer/target-resolver';
import { ValidationLayer } from './validation-layer/validation-layer';
import { W3cCoreSuite, W3cCoreTest } from './w3c-core-suite';

/**
 * The most statements per test removed and restored in the incremental check.
 */
const MAX_INCREMENTAL_STATEMENTS = 40;

/**
 * The outcome of one engine over the suite.
 */
interface SuiteOutcome {
	passCount: number;
	resultCount: number;
	failures: string[];
	nestedMatchCount: number;
	recordedPatternCount: number;
	incrementalCheckCount: number;
	incrementalMismatches: string[];
}

/**
 * Runs the W3C SHACL 1.0 Core tests through the validation layer prototype
 * (Mentor's target resolution, the recording view, per-pair engine calls and
 * compact results) for both engines and writes the outcome as Markdown.
 *
 * `PERF_W3C_MANIFEST` is the path of the Core manifest; the default is the copy
 * vendored in shacl-engine.
 */
export class EvaluatorSpikeW3c {
	private readonly _manifestPath = process.env.PERF_W3C_MANIFEST ?? 'node_modules/shacl-engine/test/assets/data-shapes/core/manifest.ttl';

	/**
	 * Runs the suite for both engines, with target nodes that no document
	 * describes as focus nodes (as SHACL requires) and without (strict
	 * "resources a document describes"), and checks incremental updates.
	 */
	async run(): Promise<void> {
		const tests = W3cCoreSuite.load(this._manifestPath);
		const cycleTests = tests.filter(test => W3cCoreSuite.hasSubclassCycle(test.dataQuads) || W3cCoreSuite.hasSubclassCycle(test.shapeQuads));
		const failureLines: string[] = [];

		this._write(`## W3C SHACL 1.0 Core through the layer\n\n${tests.length} tests; tests with an \`rdfs:subClassOf\` cycle: ${cycleTests.length}${cycleTests.length > 0 ? ` (${cycleTests.map(test => test.id).join(', ')})` : ''}\n\n`);
		this._write('| engine | undescribed target nodes | passed | results | nested `match` calls on results (bypass the recorder) | recorded patterns | incremental checks | incremental mismatches |\n| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |\n');

		for (const evaluator of [new ShaclEngineEvaluator(), new RdfValidateShaclEvaluator()]) {
			for (const includeUndescribed of [true, false]) {
				const outcome = await this._runSuite(evaluator, tests, includeUndescribed);
				const policy = includeUndescribed ? 'included' : 'left out';

				this._write(`| ${evaluator.name} | ${policy} | ${outcome.passCount}/${tests.length} | ${outcome.resultCount} | ${outcome.nestedMatchCount} | ${outcome.recordedPatternCount} | ${outcome.incrementalCheckCount} | ${outcome.incrementalMismatches.length} |\n`);

				failureLines.push(...outcome.failures.map(failure => `- ${evaluator.name}, undescribed target nodes ${policy}: ${failure}`));
				failureLines.push(...outcome.incrementalMismatches.map(mismatch => `- ${evaluator.name}, undescribed target nodes ${policy}, incremental: ${mismatch}`));
			}
		}

		this._write(`\n${failureLines.length > 0 ? failureLines.join('\n') : 'No failing tests.'}\n`);
	}

	/**
	 * Runs every test with one engine.
	 * @param evaluator The engine.
	 * @param tests The tests.
	 * @param includeUndescribed Whether target nodes no document describes are focus nodes.
	 * @returns The outcome.
	 */
	private async _runSuite(evaluator: ShapeEvaluator, tests: W3cCoreTest[], includeUndescribed: boolean): Promise<SuiteOutcome> {
		const outcome: SuiteOutcome = { passCount: 0, resultCount: 0, failures: [], nestedMatchCount: 0, recordedPatternCount: 0, incrementalCheckCount: 0, incrementalMismatches: [] };

		for (const test of tests) {
			process.stderr.write(`${evaluator.name}: ${test.id}\n`);

			const failure = await this._runTest(evaluator, test, includeUndescribed, outcome);

			if (failure) {
				outcome.failures.push(`${test.id}: ${failure}`);
			} else {
				outcome.passCount++;
			}

			if (!test.expected.failure) {
				await this._checkIncremental(evaluator, test, includeUndescribed, outcome);
			}
		}

		return outcome;
	}

	/**
	 * Runs one test through the layer and compares the outcome.
	 * @param evaluator The engine.
	 * @param test The test.
	 * @param includeUndescribed Whether target nodes no document describes are focus nodes.
	 * @param outcome The suite outcome, for the statistics.
	 * @returns A description of the failure, or undefined when the test passes.
	 */
	private async _runTest(evaluator: ShapeEvaluator, test: W3cCoreTest, includeUndescribed: boolean, outcome: SuiteOutcome): Promise<string | undefined> {
		let tuples: string[];

		try {
			const data = env.dataset(test.dataQuads);
			const { layer, recording } = await this._validateFully(evaluator, test, data, includeUndescribed);

			outcome.nestedMatchCount += recording.nestedMatchCount;
			outcome.recordedPatternCount += layer.dependencies.patternCount;
			outcome.resultCount += layer.resultCount;
			tuples = W3cCoreSuite.toTuples(layer.getResults());
		} catch (error) {
			return test.expected.failure ? undefined : `threw ${String(error instanceof Error ? error.message : error).slice(0, 150)}`;
		}

		const conforms = tuples.length === 0;

		if (test.expected.failure) {
			return conforms ? 'expected a failure, got conforms' : undefined;
		}

		if (conforms === test.expected.conforms && JSON.stringify(tuples) === JSON.stringify(test.expected.tuples)) {
			return undefined;
		}

		return `conforms ${conforms} (expected ${test.expected.conforms}), ${tuples.length} results (expected ${test.expected.tuples.length})`;
	}

	/**
	 * Removes data statements in turn and adds each back, updating the results
	 * incrementally, and compares them each time with a full validation of the
	 * changed data. Shapes stay unchanged (their own dataset). At most
	 * {@link MAX_INCREMENTAL_STATEMENTS} statements per test, evenly spread.
	 * @param evaluator The engine.
	 * @param test The test.
	 * @param includeUndescribed Whether target nodes no document describes are focus nodes.
	 * @param outcome The suite outcome to add the checks and mismatches to.
	 */
	private async _checkIncremental(evaluator: ShapeEvaluator, test: W3cCoreTest, includeUndescribed: boolean, outcome: SuiteOutcome): Promise<void> {
		const data = env.dataset(test.dataQuads);
		const { layer } = await this._validateFully(evaluator, test, data, includeUndescribed);

		const step = Math.max(1, Math.ceil(test.dataQuads.length / MAX_INCREMENTAL_STATEMENTS));
		const quads = test.dataQuads.filter((_quad, index) => index % step === 0);

		for (const quad of quads) {
			data.delete(quad);
			await layer.applyChange([], [quad]);
			await this._compareWithFull(evaluator, test, data, includeUndescribed, layer, `without ${this._describe(quad)}`, outcome);

			data.add(quad);
			await layer.applyChange([quad], []);
			await this._compareWithFull(evaluator, test, data, includeUndescribed, layer, `with ${this._describe(quad)} restored`, outcome);
		}
	}

	/**
	 * Compares the results of an incrementally updated layer with a full
	 * validation by a new engine of the same kind.
	 */
	private async _compareWithFull(evaluator: ShapeEvaluator, test: W3cCoreTest, data: rdfjs.DatasetCore, includeUndescribed: boolean, layer: ValidationLayer, label: string, outcome: SuiteOutcome): Promise<void> {
		const incremental = JSON.stringify(W3cCoreSuite.toTuples(layer.getResults()));
		const reference = evaluator instanceof ShaclEngineEvaluator ? new ShaclEngineEvaluator() : new RdfValidateShaclEvaluator();
		const full = await this._validateFully(reference, test, data, includeUndescribed);

		outcome.incrementalCheckCount++;

		if (incremental !== JSON.stringify(W3cCoreSuite.toTuples(full.layer.getResults()))) {
			outcome.incrementalMismatches.push(`${test.id} ${label}`);
		}
	}

	/**
	 * Validates the whole data graph of a test through a new layer.
	 * @param evaluator The engine; rebuilt for the data's hierarchy.
	 * @param test The test.
	 * @param data The data graph.
	 * @param includeUndescribed Whether target nodes no document describes are focus nodes.
	 * @returns The layer and its recording view.
	 */
	private async _validateFully(evaluator: ShapeEvaluator, test: W3cCoreTest, data: rdfjs.DatasetCore, includeUndescribed: boolean): Promise<{ layer: ValidationLayer; recording: RecordingDataset }> {
		const resolver = new TargetResolver(env.dataset(test.shapeQuads));
		const recording = new RecordingDataset(data, true);

		resolver.updateHierarchy(data);
		evaluator.rebuild(test.shapeQuads, resolver.getSubclassStatements(data));

		const layer = new ValidationLayer(evaluator, resolver, recording, test.shapeQuads);

		await layer.validateDocument([...data], includeUndescribed);

		return { layer, recording };
	}

	/**
	 * Describes a statement briefly for a mismatch line.
	 */
	private _describe(quad: rdfjs.Quad): string {
		return [quad.subject, quad.predicate, quad.object].map(term => term.value.replace(/.*[#/]/, '')).join(' ');
	}

	/**
	 * Writes Markdown to stdout.
	 */
	private _write(text: string): void {
		process.stdout.write(text);
	}
}

new EvaluatorSpikeW3c().run().catch(error => {
	process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
	process.exitCode = 1;
});
