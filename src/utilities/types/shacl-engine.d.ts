declare module 'shacl-engine' {
	import { DatasetCore, DataFactory, Term } from '@rdfjs/types';

	export interface ValidatorOptions {
		factory: DataFactory & { dataset(): DatasetCore };
		coverage?: boolean;
		debug?: boolean;
		details?: boolean;
		trace?: boolean;
		[key: string]: any;
	}

	export interface ValidateOptions {
		dataset: DatasetCore;
	}

	/**
	 * A node in a validation result that is either a plain RDF/JS term or a
	 * grapoi pointer wrapping one; shacl-engine emits both shapes depending on
	 * the constraint, so consumers read `term?.value ?? value`.
	 */
	export interface TermOrPointer {
		term?: Term;
		value?: string;
	}

	export interface ValidationResult {
		focusNode: TermOrPointer | null;
		severity: Term | null;
		constraintComponent: Term | null;
		message: Term[] | null;
		path: { predicates: Term[] }[] | null;
		value: TermOrPointer | null;
		shape: { ptr: { term: Term } } | null;
		results: ValidationResult[];
	}

	export interface ValidationReport {
		conforms: boolean;
		dataset: DatasetCore;
		results: ValidationResult[];
	}

	/**
	 * A grapoi pointer list: the nodes of a dataset that shacl-engine walks.
	 */
	export interface PathList {
		/**
		 * The terms the pointers point to.
		 */
		readonly terms: Term[];

		/**
		 * Points to the given terms in the same dataset.
		 */
		node(terms: Term[]): PathList;

		/**
		 * Follows the given predicates backwards, from objects to subjects.
		 */
		in(predicates: Term[]): PathList;

		/**
		 * Creates a pointer list of the same kind with the given arguments; with
		 * `ptrs: undefined` and a dataset it points to any node of that dataset.
		 */
		clone(args: { dataset?: DatasetCore; ptrs?: undefined }): PathList;
	}

	/**
	 * The context a shape resolves its targets in.
	 */
	export interface TargetContext {
		/**
		 * A pointer to any node of the data graph.
		 */
		focusNode: PathList;
	}

	/**
	 * A compiled shape.
	 */
	export interface Shape {
		/**
		 * Resolves the focus nodes the shape targets in the data graph.
		 */
		resolveTargets(context: TargetContext): Promise<PathList>;
	}

	export class Validator {
		constructor(shapes: DatasetCore, options: ValidatorOptions);

		/**
		 * A pointer to any node of the shapes graph.
		 */
		readonly shapesPtr: PathList;

		/**
		 * The shapes a validation run validates at the top level: those with targets
		 * and those typed `sh:NodeShape` or `sh:PropertyShape`.
		 */
		readonly shapes: { get(term: Term): Shape | undefined };

		validate(data: ValidateOptions): Promise<ValidationReport>;
	}
}
