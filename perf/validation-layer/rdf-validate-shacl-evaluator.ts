import * as rdfjs from '@rdfjs/types';
import env from '@zazuko/env';
import SHACLValidator from 'rdf-validate-shacl';
import { CompactResult } from './compact-result';
import { ShapeEvaluator } from './shape-evaluator';
import { TermKey } from './term-key';

const SH = 'http://www.w3.org/ns/shacl#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';

/**
 * The fields of an rdf-validate-shacl result the layer reads.
 */
interface EngineResult {
	focusNode: rdfjs.Term;
	path: rdfjs.Term | null;
	value: rdfjs.Term | null;
	sourceShape: rdfjs.Term;
	sourceConstraintComponent: rdfjs.Term;
	severity: rdfjs.Term;
	message: rdfjs.Term[];
	dataset: rdfjs.DatasetCore;
}

/**
 * The parts of the rdf-validate-shacl validator the layer uses beyond the typings.
 */
interface EngineValidator {
	validationEngine: { initReport(): void };
	validateNode(data: rdfjs.DatasetCore, focusNode: rdfjs.Term, shape: rdfjs.Term): Promise<{ results: EngineResult[] }>;
	validate(data: rdfjs.DatasetCore): Promise<{ results: EngineResult[] }>;
}

/**
 * Evaluates shapes with rdf-validate-shacl, which reads the class hierarchy from
 * the data graph, so the recording view sees those reads.
 */
export class RdfValidateShaclEvaluator implements ShapeEvaluator {
	readonly name = 'rdf-validate-shacl 0.7.0';

	readonly readsHierarchyFromShapes = false;

	private _validator: EngineValidator | undefined;

	/**
	 * Builds a new validator over the shapes; the hierarchy is not needed.
	 * @param shapeQuads The statements of the shapes graph.
	 */
	rebuild(shapeQuads: rdfjs.Quad[], _subclassQuads: rdfjs.Quad[]): void {
		this._validator = new SHACLValidator(env.dataset([...shapeQuads]), { factory: env }) as unknown as EngineValidator;
	}

	/**
	 * Nothing to do: rdf-validate-shacl compiles every shape in its constructor.
	 */
	compileAll(): void { }

	/**
	 * Validates a focus node against one shape. The report and the node check
	 * counters are reset first, as the validator would accumulate them otherwise.
	 * @param data The data graph.
	 * @param focusNode The focus node.
	 * @param shape The shape.
	 * @returns The compact results.
	 */
	async validate(data: rdfjs.DatasetCore, focusNode: rdfjs.Term, shape: rdfjs.Term): Promise<CompactResult[]> {
		this._validator!.validationEngine.initReport();

		const report = await this._validator!.validateNode(data, focusNode, shape);

		return report.results.map(result => this._toCompact(result));
	}

	/**
	 * Validates several focus nodes against one shape, one engine call each:
	 * rdf-validate-shacl validates one node per call.
	 * @param data The data graph.
	 * @param focusNodes The focus nodes.
	 * @param shape The shape.
	 * @returns The compact results.
	 */
	async validateMany(data: rdfjs.DatasetCore, focusNodes: rdfjs.Term[], shape: rdfjs.Term): Promise<CompactResult[]> {
		const results: CompactResult[] = [];

		for (const focusNode of focusNodes) {
			results.push(...await this.validate(data, focusNode, shape));
		}

		return results;
	}

	/**
	 * Validates a whole data graph with rdf-validate-shacl's own target resolution.
	 * @param data The data graph.
	 * @returns The number of results.
	 */
	async validateGraph(data: rdfjs.DatasetCore): Promise<number> {
		const report = await this._validator!.validate(data);

		return report.results.length;
	}

	/**
	 * Converts an engine result into a compact result.
	 * @param result The engine result.
	 * @returns The compact result.
	 */
	private _toCompact(result: EngineResult): CompactResult {
		const path = result.path;
		const value = result.value;

		return {
			focusNode: TermKey.of(result.focusNode),
			path: path ? this._renderPath(result.dataset, path) : undefined,
			value: value ? TermKey.of(value) : undefined,
			shape: TermKey.of(result.sourceShape),
			component: result.sourceConstraintComponent.value,
			severity: result.severity.value,
			message: result.message[0]?.value
		};
	}

	/**
	 * Renders a path from the report: a predicate path as its IRI, any other path SPARQL-like.
	 * @param dataset The report dataset.
	 * @param path The path node.
	 * @returns The rendering.
	 */
	private _renderPath(dataset: rdfjs.DatasetCore, path: rdfjs.Term): string {
		return path.termType === 'NamedNode' ? path.value : this._renderComplexPath(dataset, path);
	}

	/**
	 * Renders a path node SPARQL-like, IRIs in angle brackets.
	 */
	private _renderComplexPath(dataset: rdfjs.DatasetCore, path: rdfjs.Term): string {
		if (path.termType === 'NamedNode') {
			return `<${path.value}>`;
		}

		const object = (predicate: string) => this._getObject(dataset, path, predicate);
		const unary: [string, string, string][] = [['inversePath', '^', ''], ['zeroOrMorePath', '', '*'], ['oneOrMorePath', '', '+'], ['zeroOrOnePath', '', '?']];

		for (const [name, prefix, suffix] of unary) {
			const inner = object(SH + name);

			if (inner) {
				return `${prefix}${this._renderComplexPath(dataset, inner)}${suffix}`;
			}
		}

		const alternatives = object(SH + 'alternativePath');

		if (alternatives) {
			return `(${this._readList(dataset, alternatives).map(item => this._renderComplexPath(dataset, item)).join('|')})`;
		}

		return this._readList(dataset, path).map(item => this._renderComplexPath(dataset, item)).join('/');
	}

	/**
	 * Reads the items of an RDF list.
	 */
	private _readList(dataset: rdfjs.DatasetCore, list: rdfjs.Term): rdfjs.Term[] {
		const items: rdfjs.Term[] = [];

		let current: rdfjs.Term | undefined = list;

		while (current && current.value !== RDF + 'nil') {
			const first = this._getObject(dataset, current, RDF + 'first');

			if (first) {
				items.push(first);
			}

			current = this._getObject(dataset, current, RDF + 'rest');
		}

		return items;
	}

	/**
	 * Returns the first object of a subject and predicate.
	 */
	private _getObject(dataset: rdfjs.DatasetCore, subject: rdfjs.Term, predicate: string): rdfjs.Term | undefined {
		for (const quad of dataset.match(subject, env.namedNode(predicate), null)) {
			return quad.object;
		}

		return undefined;
	}
}
