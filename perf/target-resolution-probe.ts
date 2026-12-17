import { Validator } from 'shacl-engine';

/**
 * The part of a shacl-engine shape the probe wraps.
 */
interface ResolvableShape {
	/**
	 * Resolves the focus nodes of the shape in the data graph.
	 */
	resolveTargets(context: unknown): Promise<{ terms: unknown[] }>;
}

/**
 * Times shacl-engine's target resolution apart from the constraint checks. It
 * wraps `resolveTargets` on the prototype of the shapes of a compiled validator,
 * so it also covers the shapes the engine compiles lazily during validation;
 * the remainder of a validation run is spent in the constraint checks and in
 * building the report. The wrapper adds two clock reads per shape and run.
 */
export class TargetResolutionProbe {
	/**
	 * The time spent resolving targets since the last reset, in milliseconds.
	 */
	elapsedMs = 0;

	/**
	 * The number of focus nodes resolved since the last reset.
	 */
	focusNodeCount = 0;

	private _attachedPrototype: ResolvableShape | undefined;

	/**
	 * Wraps the target resolution of the shapes of a validator; idempotent.
	 * @param validator A compiled validator that holds at least one shape.
	 * @throws If the validator holds no shape.
	 */
	attach(validator: Validator): void {
		if (this._attachedPrototype) {
			return;
		}

		const shapes = (validator as unknown as { shapes: Map<unknown, ResolvableShape> }).shapes;
		const firstShape = shapes.values().next().value;

		if (!firstShape) {
			throw new Error('The validator holds no shape to probe.');
		}

		const prototype = Object.getPrototypeOf(firstShape) as ResolvableShape;
		const resolveTargets = prototype.resolveTargets;
		const record = (start: number, focusNodeCount: number) => {
			this.elapsedMs += performance.now() - start;
			this.focusNodeCount += focusNodeCount;
		};

		prototype.resolveTargets = async function (this: ResolvableShape, context: unknown) {
			const start = performance.now();
			const targets = await resolveTargets.call(this, context);

			record(start, targets.terms.length);

			return targets;
		};

		this._attachedPrototype = prototype;
	}

	/**
	 * Sets the time and the focus node count back to zero.
	 */
	reset(): void {
		this.elapsedMs = 0;
		this.focusNodeCount = 0;
	}
}
