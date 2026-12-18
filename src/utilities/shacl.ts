import { rdf, sh, SH, Store } from '@faubulous/mentor-rdf';
import { InferenceUri } from '@src/providers/inference-uri';

/**
 * Returns the human-readable label of a SHACL severity IRI (`Violation`,
 * `Warning`, `Info`), or the IRI itself when it is not a known severity.
 */
export function getSeverityLabel(severity: string): string {
	switch (severity) {
		case SH.Violation: return 'Violation';
		case SH.Warning: return 'Warning';
		case SH.Info: return 'Info';
		default: return severity;
	}
}

/**
 * Returns the sorted URIs of all graphs in the store that contain SHACL shape
 * definitions (`sh:NodeShape` or `sh:PropertyShape`), skipping inference graphs.
 */
export function getShapeGraphCandidates(store: Store): string[] {
	const result: string[] = [];

	for (const graphUri of store.getGraphs().sort()) {
		if (InferenceUri.isInferenceUri(graphUri)) {
			continue;
		}

		const hasShapes =
			store.any(graphUri, null, rdf.type, sh.NodeShape) ||
			store.any(graphUri, null, rdf.type, sh.PropertyShape);

		if (hasShapes) {
			result.push(graphUri);
		}
	}

	return result;
}

/**
 * Whether the asserted statements of a graph contain at least one shape as SHACL Core defines it:
 * a node typed `sh:NodeShape` or `sh:PropertyShape`, the subject of a target predicate or of
 * `sh:path`, or a value of `sh:property` or `sh:node`. Inferred statements never count, so a
 * vocabulary whose reasoner infers shape types is no shapes graph.
 * @param store The store.
 * @param graphUri The graph URI.
 */
export function isShapesGraph(store: Store, graphUri: string): boolean {
	if (store.any(graphUri, null, rdf.type, sh.NodeShape, false) || store.any(graphUri, null, rdf.type, sh.PropertyShape, false)) {
		return true;
	}

	const predicates = [sh.targetClass, sh.targetNode, sh.targetSubjectsOf, sh.targetObjectsOf, sh.path, sh.property, sh.node];

	return predicates.some(predicate => store.any(graphUri, null, predicate, null, false));
}
