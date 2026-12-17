import * as rdfjs from '@rdfjs/types';
import { CompactResult } from './compact-result';

/**
 * An engine that evaluates one shape on one focus node the layer chose.
 */
export interface ShapeEvaluator {
	/**
	 * The name and version of the engine.
	 */
	readonly name: string;

	/**
	 * Whether the engine reads `rdfs:subClassOf` from the shapes graph, so that
	 * the data's hierarchy must be compiled in and rebuilt after it changes.
	 */
	readonly readsHierarchyFromShapes: boolean;

	/**
	 * Compiles the shapes.
	 * @param shapeQuads The statements of the shapes graph.
	 * @param subclassQuads The `rdfs:subClassOf` statements of the data graph.
	 */
	rebuild(shapeQuads: rdfjs.Quad[], subclassQuads: rdfjs.Quad[]): void;

	/**
	 * Compiles every shape now instead of on its first validation.
	 */
	compileAll(): void;

	/**
	 * Validates a focus node against a shape.
	 * @param data The data graph.
	 * @param focusNode The focus node.
	 * @param shape The shape.
	 * @returns The results, empty when the node conforms.
	 */
	validate(data: rdfjs.DatasetCore, focusNode: rdfjs.Term, shape: rdfjs.Term): Promise<CompactResult[]>;

	/**
	 * Validates several focus nodes against a shape in one engine call, which
	 * gives up the per-pair dependency records (a measure of per-call cost).
	 * @param data The data graph.
	 * @param focusNodes The focus nodes.
	 * @param shape The shape.
	 * @returns The results.
	 */
	validateMany(data: rdfjs.DatasetCore, focusNodes: rdfjs.Term[], shape: rdfjs.Term): Promise<CompactResult[]>;

	/**
	 * Validates a whole data graph with the engine's own target resolution, as a
	 * reference without the layer.
	 * @param data The data graph.
	 * @returns The number of results.
	 */
	validateGraph(data: rdfjs.DatasetCore): Promise<number>;
}
