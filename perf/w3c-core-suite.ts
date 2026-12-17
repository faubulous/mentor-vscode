import * as fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
import * as rdfjs from '@rdfjs/types';
import env from '@zazuko/env';
import { Parser } from 'n3';
import { CompactResult } from './validation-layer/compact-result';

const SH = 'http://www.w3.org/ns/shacl#';
const MF = 'http://www.w3.org/2001/sw/DataAccess/tests/test-manifest#';
const SHT = 'http://www.w3.org/ns/shacl-test#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';

/**
 * The expected outcome of a test: a failure, or conformance with result tuples.
 */
export interface ExpectedOutcome {
	/**
	 * Whether the test expects the validation to fail.
	 */
	failure: boolean;

	/**
	 * Whether the data conforms.
	 */
	conforms: boolean;

	/**
	 * The sorted result tuples.
	 */
	tuples: string[];
}

/**
 * One test of the W3C SHACL Core suite.
 */
export interface W3cCoreTest {
	/**
	 * The path of the manifest below `data-shapes/`.
	 */
	id: string;

	/**
	 * The statements of the data graph.
	 */
	dataQuads: rdfjs.Quad[];

	/**
	 * The statements of the shapes graph; the same array as the data when both are one file.
	 */
	shapeQuads: rdfjs.Quad[];

	/**
	 * The expected outcome.
	 */
	expected: ExpectedOutcome;
}

/**
 * Reads the W3C SHACL 1.0 Core test suite from its manifests (as vendored in
 * shacl-engine) and compares results as tuples of focus node, path, value,
 * source shape, constraint component and severity, blank nodes as `_:`.
 */
export class W3cCoreSuite {
	/**
	 * Reads every test reachable from a manifest.
	 * @param manifestPath The path of the root manifest.
	 * @returns The tests.
	 */
	static load(manifestPath: string): W3cCoreTest[] {
		const tests: W3cCoreTest[] = [];

		W3cCoreSuite._collect(pathToFileURL(manifestPath).href, tests);

		return tests;
	}

	/**
	 * Converts compact results into sorted tuples.
	 * @param results The results.
	 * @returns The tuples.
	 */
	static toTuples(results: CompactResult[]): string[] {
		const blank = (key: string | undefined) => key === undefined ? '-' : key.startsWith('_:') ? '_:' : key;
		const path = (key: string | undefined) => key === undefined ? '-' : /^[<^(]/.test(key) ? '_:' : key;

		return results
			.map(result => [blank(result.focusNode), path(result.path), blank(result.value), blank(result.shape), result.component, result.severity].join(' | '))
			.sort();
	}

	/**
	 * Indicates whether `rdfs:subClassOf` statements form a cycle, self-loops included.
	 * @param quads The statements.
	 * @returns `true` when there is a cycle.
	 */
	static hasSubclassCycle(quads: Iterable<rdfjs.Quad>): boolean {
		const superclasses = new Map<string, string[]>();

		for (const quad of quads) {
			if (quad.predicate.value === RDFS + 'subClassOf') {
				superclasses.set(quad.subject.value, [...(superclasses.get(quad.subject.value) ?? []), quad.object.value]);
			}
		}

		const done = new Set<string>();
		const visiting = new Set<string>();
		const visit = (node: string): boolean => {
			if (visiting.has(node)) {
				return true;
			}

			if (done.has(node)) {
				return false;
			}

			visiting.add(node);

			const found = (superclasses.get(node) ?? []).some(visit);

			visiting.delete(node);
			done.add(node);

			return found;
		};

		return [...superclasses.keys()].some(visit);
	}

	/**
	 * Collects the tests of a manifest and the manifests it includes.
	 */
	private static _collect(manifestUrl: string, tests: W3cCoreTest[]): void {
		const manifest = env.dataset(W3cCoreSuite._parse(manifestUrl));
		const manifestNode = env.namedNode(manifestUrl);

		for (const quad of manifest.match(manifestNode, env.namedNode(MF + 'include'))) {
			W3cCoreSuite._collect(quad.object.value, tests);
		}

		for (const quad of manifest.match(manifestNode, env.namedNode(MF + 'entries'))) {
			let list: rdfjs.Term | undefined = quad.object;

			while (list && list.value !== RDF + 'nil') {
				const entry = W3cCoreSuite._one(manifest, list, RDF + 'first')!;

				tests.push(W3cCoreSuite._readTest(manifest, manifestUrl, entry));

				list = W3cCoreSuite._one(manifest, list, RDF + 'rest');
			}
		}
	}

	/**
	 * Reads one test entry.
	 */
	private static _readTest(manifest: rdfjs.DatasetCore, manifestUrl: string, entry: rdfjs.Term): W3cCoreTest {
		const action = W3cCoreSuite._one(manifest, entry, MF + 'action')!;
		const result = W3cCoreSuite._one(manifest, entry, MF + 'result')!;
		const dataUrl = W3cCoreSuite._one(manifest, action, SHT + 'dataGraph')!.value;
		const shapesUrl = W3cCoreSuite._one(manifest, action, SHT + 'shapesGraph')!.value;
		const dataQuads = W3cCoreSuite._parse(dataUrl);
		const shapeQuads = shapesUrl === dataUrl ? dataQuads : W3cCoreSuite._parse(shapesUrl);
		const isFailure = result.termType === 'NamedNode';

		return {
			id: manifestUrl.replace(/.*data-shapes\//, ''),
			dataQuads,
			shapeQuads,
			expected: {
				failure: isFailure,
				conforms: !isFailure && W3cCoreSuite._one(manifest, result, SH + 'conforms')?.value === 'true',
				tuples: isFailure ? [] : W3cCoreSuite._expectedTuples(manifest, result)
			}
		};
	}

	/**
	 * Reads the expected results of a report as tuples.
	 */
	private static _expectedTuples(manifest: rdfjs.DatasetCore, report: rdfjs.Term): string[] {
		const key = (term: rdfjs.Term | undefined) => {
			if (!term) {
				return '-';
			}

			if (term.termType === 'BlankNode') {
				return '_:';
			}

			if (term.termType === 'Literal') {
				return `"${term.value}"@${term.language}^^${term.datatype.value}`;
			}

			return term.value;
		};
		const fields = ['focusNode', 'resultPath', 'value', 'sourceShape', 'sourceConstraintComponent', 'resultSeverity'];

		return [...manifest.match(report, env.namedNode(SH + 'result'))]
			.map(quad => fields.map(field => key(W3cCoreSuite._one(manifest, quad.object, SH + field))).join(' | '))
			.sort();
	}

	/**
	 * Parses a Turtle file given by its file URL.
	 */
	private static _parse(url: string): rdfjs.Quad[] {
		return new Parser({ baseIRI: url }).parse(fs.readFileSync(fileURLToPath(url), 'utf8')) as rdfjs.Quad[];
	}

	/**
	 * Returns the first object of a subject and predicate.
	 */
	private static _one(dataset: rdfjs.DatasetCore, subject: rdfjs.Term, predicate: string): rdfjs.Term | undefined {
		for (const quad of dataset.match(subject, env.namedNode(predicate))) {
			return quad.object;
		}

		return undefined;
	}
}
