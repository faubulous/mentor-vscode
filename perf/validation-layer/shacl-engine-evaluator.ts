import * as rdfjs from '@rdfjs/types';
import env from '@zazuko/env';
import { Validator } from 'shacl-engine';
import { CompactResult } from './compact-result';
import { ShapeEvaluator } from './shape-evaluator';
import { TermKey } from './term-key';

/**
 * A step of a shacl-engine path.
 */
interface PathStep {
	quantifier: 'one' | 'zeroOrMore' | 'oneOrMore' | 'zeroOrOne';
	start: 'subject' | 'object';
	predicates: rdfjs.Term[];
}

/**
 * A term, or a grapoi pointer holding one.
 */
type TermOrPointer = rdfjs.Term | { term: rdfjs.Term };

/**
 * The fields of a shacl-engine result the layer reads.
 */
interface EngineResult {
	focusNode: TermOrPointer;
	path: PathStep[] | undefined;
	value: TermOrPointer | undefined;
	shape: { ptr: { term: rdfjs.Term } };
	constraintComponent: rdfjs.Term;
	severity: rdfjs.Term;
	message: rdfjs.Term[];
}

/**
 * The parts of the shacl-engine validator the layer uses beyond the typings.
 */
interface EngineValidator {
	shapes: Map<unknown, { shapeValidator: unknown }>;
	validate(data: { dataset: rdfjs.DatasetCore; terms?: rdfjs.Term[] }, shapes?: { terms: rdfjs.Term[] }[]): Promise<{ results: EngineResult[] }>;
}

/**
 * Evaluates shapes with shacl-engine. The data's `rdfs:subClassOf` statements
 * are compiled in with the shapes, because shacl-engine 1.x resolves
 * subclasses of `sh:class` from the shapes graph (rdf-ext/shacl-engine#42).
 */
export class ShaclEngineEvaluator implements ShapeEvaluator {
	readonly name = 'shacl-engine 1.1.6';

	readonly readsHierarchyFromShapes = true;

	private _validator: EngineValidator | undefined;

	/**
	 * Creates an evaluator.
	 * @param _isCompacting Whether results are converted into compact results; off only to measure the conversion.
	 */
	constructor(private readonly _isCompacting = true) { }

	/**
	 * Builds the shapes dataset with the data's hierarchy and a new validator.
	 * @param shapeQuads The statements of the shapes graph.
	 * @param subclassQuads The `rdfs:subClassOf` statements of the data graph.
	 */
	rebuild(shapeQuads: rdfjs.Quad[], subclassQuads: rdfjs.Quad[]): void {
		const dataset = env.dataset([...shapeQuads, ...subclassQuads]);

		this._validator = new Validator(dataset, { factory: env }) as unknown as EngineValidator;
	}

	/**
	 * Compiles every shape the validator knows, which it otherwise does lazily.
	 */
	compileAll(): void {
		for (const shape of this._validator!.shapes.values()) {
			void shape.shapeValidator;
		}
	}

	/**
	 * Validates a focus node against one shape.
	 * @param data The data graph.
	 * @param focusNode The focus node.
	 * @param shape The shape.
	 * @returns The compact results.
	 */
	async validate(data: rdfjs.DatasetCore, focusNode: rdfjs.Term, shape: rdfjs.Term): Promise<CompactResult[]> {
		return this.validateMany(data, [focusNode], shape);
	}

	/**
	 * Validates several focus nodes against one shape in one call.
	 * @param data The data graph.
	 * @param focusNodes The focus nodes.
	 * @param shape The shape.
	 * @returns The compact results.
	 */
	async validateMany(data: rdfjs.DatasetCore, focusNodes: rdfjs.Term[], shape: rdfjs.Term): Promise<CompactResult[]> {
		const report = await this._validator!.validate({ dataset: data, terms: focusNodes }, [{ terms: [shape] }]);

		return this._isCompacting ? report.results.map(result => this._toCompact(result)) : [];
	}

	/**
	 * Validates a whole data graph with shacl-engine's own target resolution.
	 * @param data The data graph.
	 * @returns The number of results.
	 */
	async validateGraph(data: rdfjs.DatasetCore): Promise<number> {
		const report = await this._validator!.validate({ dataset: data });

		return report.results.length;
	}

	/**
	 * Converts an engine result into a compact result.
	 * @param result The engine result.
	 * @returns The compact result.
	 */
	private _toCompact(result: EngineResult): CompactResult {
		const value = result.value ? this._toTerm(result.value) : undefined;

		return {
			focusNode: TermKey.of(this._toTerm(result.focusNode)),
			path: result.path ? this._renderPath(result.path) : undefined,
			value: value ? TermKey.of(value) : undefined,
			shape: TermKey.of(result.shape.ptr.term),
			component: result.constraintComponent.value,
			severity: result.severity.value,
			message: result.message[0]?.value
		};
	}

	/**
	 * Returns the term of a term or pointer.
	 */
	private _toTerm(value: TermOrPointer): rdfjs.Term {
		return 'termType' in value ? value : value.term;
	}

	/**
	 * Renders a path: a predicate path as its IRI, any other path SPARQL-like.
	 * @param steps The steps of the path.
	 * @returns The rendering.
	 */
	private _renderPath(steps: PathStep[]): string {
		const [first] = steps;

		if (steps.length === 1 && first.quantifier === 'one' && first.start === 'subject' && first.predicates.length === 1) {
			return first.predicates[0].value;
		}

		return steps.map(step => this._renderStep(step)).join('/');
	}

	/**
	 * Renders one step of a complex path.
	 */
	private _renderStep(step: PathStep): string {
		const predicates = step.predicates.map(predicate => `<${predicate.value}>`);
		const base = predicates.length > 1 ? `(${predicates.join('|')})` : predicates[0];
		const inverse = step.start === 'object' ? `^${base}` : base;
		const suffixes = { one: '', zeroOrMore: '*', oneOrMore: '+', zeroOrOne: '?' };

		return inverse + suffixes[step.quantifier];
	}
}
