import * as rdfjs from '@rdfjs/types';
import { CompactResult } from './compact-result';
import { DependencyIndex } from './dependency-index';
import { RecordingDataset } from './recording-dataset';
import { ShapeEvaluator } from './shape-evaluator';
import { TargetPair, TargetResolver } from './target-resolver';
import { TermKey } from './term-key';

const RDFS_SUB_CLASS_OF = 'http://www.w3.org/2000/01/rdf-schema#subClassOf';

/**
 * The outcome of applying a change of the data graph.
 */
export interface ChangeOutcome {
	/**
	 * The number of pairs validated again or for the first time.
	 */
	validatedPairCount: number;

	/**
	 * The number of pairs removed because their focus node lost the target.
	 */
	removedPairCount: number;

	/**
	 * Whether the change touched the class hierarchy.
	 */
	changedHierarchy: boolean;
}

/**
 * A minimal validation layer: resolves (shape, focus node) pairs with Mentor's
 * own target resolution, has the engine evaluate each pair on its own through
 * the recording view, keeps compact results per pair, and after a change
 * validates again only the pairs whose recorded patterns match a changed
 * statement or whose targets changed.
 */
export class ValidationLayer {
	/**
	 * The patterns each pair read.
	 */
	readonly dependencies = new DependencyIndex();

	private readonly _results = new Map<number, CompactResult[]>();

	private readonly _pairIds = new Map<string, number>();

	private readonly _pairShapes: number[] = [];

	private readonly _pairFocusNodes: (rdfjs.Term | undefined)[] = [];

	private readonly _pairsByFocusNode = new Map<string, number[]>();

	private _wasEmpty = false;

	/**
	 * Creates a layer.
	 * @param _evaluator The engine, already built.
	 * @param _resolver The target resolution, with the hierarchy computed.
	 * @param _data The recording view of the data graph.
	 * @param _shapeQuads The statements of the shapes graph, to rebuild the engine after a hierarchy change.
	 * @param _isRecording Whether to record the patterns of each pair (off only to measure the overhead).
	 */
	constructor(
		private readonly _evaluator: ShapeEvaluator,
		private readonly _resolver: TargetResolver,
		private readonly _data: RecordingDataset,
		private readonly _shapeQuads: rdfjs.Quad[],
		private readonly _isRecording = true
	) { }

	/**
	 * The number of live (shape, focus node) pairs.
	 */
	get pairCount(): number {
		return this._pairIds.size;
	}

	/**
	 * The number of results.
	 */
	get resultCount(): number {
		let count = 0;

		for (const results of this._results.values()) {
			count += results.length;
		}

		return count;
	}

	/**
	 * Returns every result.
	 */
	getResults(): CompactResult[] {
		return [...this._results.values()].flat();
	}

	/**
	 * Returns the results of the pairs of the given focus nodes.
	 * @param focusNodeKeys The keys of the focus nodes.
	 * @returns The results.
	 */
	getResultsOf(focusNodeKeys: Iterable<string>): CompactResult[] {
		const results: CompactResult[] = [];

		for (const key of focusNodeKeys) {
			for (const pairId of this._pairsByFocusNode.get(key) ?? []) {
				results.push(...(this._results.get(pairId) ?? []));
			}
		}

		return results;
	}

	/**
	 * Resolves the pairs of a document and validates those not validated yet.
	 * @param documentQuads The asserted statements of the document.
	 * @param includeUndescribedTargetNodes Whether target nodes the document does not describe are focus nodes too.
	 * @returns The number of pairs validated.
	 */
	async validateDocument(documentQuads: Iterable<rdfjs.Quad>, includeUndescribedTargetNodes = false): Promise<number> {
		const pairs = this._resolver.resolveDocument(this._data, documentQuads, includeUndescribedTargetNodes);

		return this.validatePairs(pairs);
	}

	/**
	 * Validates the pairs not validated yet.
	 * @param pairs The pairs.
	 * @returns The number of pairs validated.
	 */
	async validatePairs(pairs: TargetPair[]): Promise<number> {
		let count = 0;

		this._wasEmpty = this._isDataEmpty();

		for (const pair of pairs) {
			const { pairId, isNew } = this._getOrCreatePair(pair.shapeIndex, pair.focusNode);

			if (isNew) {
				await this._validatePair(pairId);
				count++;
			}
		}

		return count;
	}

	/**
	 * Updates the results after statements were added to or removed from the
	 * data graph (the store already holds the change).
	 * @param added The added statements.
	 * @param removed The removed statements.
	 * @returns What was done.
	 */
	async applyChange(added: rdfjs.Quad[], removed: rdfjs.Quad[]): Promise<ChangeOutcome> {
		const changes = [...added, ...removed];
		const changedHierarchy = changes.some(quad => quad.predicate.value === RDFS_SUB_CLASS_OF);

		const affected = new Set<number>();
		const retargetedNodes = this._collectChangedNodes(changes);

		if (changedHierarchy) {
			this._rebuildHierarchy(affected, retargetedNodes);
		}

		for (const quad of changes) {
			this.dependencies.collectAffected(quad, affected);
		}

		this._addAllOnEmptinessChange(affected);

		const removedPairCount = this._retargetNodes(retargetedNodes, affected);

		for (const pairId of affected) {
			if (this._pairFocusNodes[pairId] !== undefined) {
				await this._validatePair(pairId);
			}
		}

		return { validatedPairCount: affected.size, removedPairCount, changedHierarchy };
	}

	/**
	 * Removes every pair, result and record.
	 */
	clear(): void {
		this.dependencies.clear();
		this._results.clear();
		this._pairIds.clear();
		this._pairShapes.length = 0;
		this._pairFocusNodes.length = 0;
		this._pairsByFocusNode.clear();
	}

	/**
	 * Removes the dependency records only, e.g. to measure their memory.
	 */
	clearDependencies(): void {
		this.dependencies.clear();
	}

	/**
	 * Recomputes the targeted classes and adds the instances of the targeted
	 * classes before and after, and every current focus node, to the nodes to
	 * retarget. An engine that reads the hierarchy from the shapes graph is
	 * rebuilt, and as its reads of the hierarchy are not recorded, every pair is
	 * validated again.
	 * @param affected The affected pairs.
	 * @param retargetedNodes The nodes whose targets are resolved again.
	 */
	private _rebuildHierarchy(affected: Set<number>, retargetedNodes: Map<string, rdfjs.Term>): void {
		const addAll = (nodes: Map<string, rdfjs.Term>) => nodes.forEach((node, key) => retargetedNodes.set(key, node));

		addAll(this._resolver.getInstancesOfTargetedClasses(this._data));

		this._resolver.updateHierarchy(this._data);

		addAll(this._resolver.getInstancesOfTargetedClasses(this._data));

		for (const pairId of this._pairIds.values()) {
			retargetedNodes.set(TermKey.of(this._pairFocusNodes[pairId]!), this._pairFocusNodes[pairId]!);
		}

		if (this._evaluator.readsHierarchyFromShapes) {
			this._evaluator.rebuild(this._shapeQuads, this._resolver.getSubclassStatements(this._data));
			this._pairIds.forEach(pairId => affected.add(pairId));
		}
	}

	/**
	 * Collects the nodes whose targets a change may change: the subjects, and
	 * the objects of `sh:targetObjectsOf` predicates.
	 * @param changes The changed statements.
	 * @returns The nodes by key.
	 */
	private _collectChangedNodes(changes: rdfjs.Quad[]): Map<string, rdfjs.Term> {
		const nodes = new Map<string, rdfjs.Term>();
		const objectsOfPredicates = this._resolver.objectsOfPredicates;

		for (const quad of changes) {
			nodes.set(TermKey.of(quad.subject), quad.subject);

			if (objectsOfPredicates.has(quad.predicate.value)) {
				nodes.set(TermKey.of(quad.object), quad.object);
			}
		}

		return nodes;
	}

	/**
	 * Indicates whether the data graph is empty by looking for one statement,
	 * which is cheaper than counting it after every change.
	 */
	private _isDataEmpty(): boolean {
		for (const _quad of this._data) {
			return false;
		}

		return true;
	}

	/**
	 * Adds every pair when the data graph became empty or non-empty, the
	 * dependency of the emptiness checks shacl-engine makes.
	 * @param affected The affected pairs.
	 */
	private _addAllOnEmptinessChange(affected: Set<number>): void {
		const isEmpty = this._isDataEmpty();

		if (isEmpty !== this._wasEmpty) {
			this._pairIds.forEach(pairId => affected.add(pairId));
		}

		this._wasEmpty = isEmpty;
	}

	/**
	 * Resolves the targets of nodes again: new pairs are added to the affected
	 * set, pairs that lost their target removed. Whether a document still
	 * describes the node is not checked (a shortcut of the spike).
	 * @param nodes The nodes by key.
	 * @param affected The affected pairs.
	 * @returns The number of removed pairs.
	 */
	private _retargetNodes(nodes: Map<string, rdfjs.Term>, affected: Set<number>): number {
		let removedCount = 0;

		for (const [nodeKey, node] of nodes) {
			const shapes = this._resolver.getShapesOfNode(this._data, node);

			for (const pairId of [...(this._pairsByFocusNode.get(nodeKey) ?? [])]) {
				if (!shapes.delete(this._pairShapes[pairId])) {
					this._removePair(pairId, nodeKey);
					affected.delete(pairId);
					removedCount++;
				}
			}

			for (const shapeIndex of shapes) {
				affected.add(this._getOrCreatePair(shapeIndex, node).pairId);
			}
		}

		return removedCount;
	}

	/**
	 * Validates one pair through the recording view and stores results and patterns.
	 * @param pairId The id of the pair.
	 */
	private async _validatePair(pairId: number): Promise<void> {
		const patterns = this._isRecording ? new Set<string>() : undefined;
		const shape = this._resolver.shapes[this._pairShapes[pairId]].term;

		this._data.recorder = patterns;

		let results: CompactResult[];

		try {
			results = await this._evaluator.validate(this._data, this._pairFocusNodes[pairId]!, shape);
		} finally {
			this._data.recorder = undefined;
		}

		if (results.length > 0) {
			this._results.set(pairId, results);
		} else {
			this._results.delete(pairId);
		}

		if (patterns) {
			this.dependencies.set(pairId, patterns);
		}
	}

	/**
	 * Returns the id of a pair, creating it if needed.
	 * @param shapeIndex The index of the shape.
	 * @param focusNode The focus node.
	 * @returns The id and whether the pair is new.
	 */
	private _getOrCreatePair(shapeIndex: number, focusNode: rdfjs.Term): { pairId: number; isNew: boolean } {
		const focusKey = TermKey.of(focusNode);
		const pairKey = shapeIndex + TermKey.SEPARATOR + focusKey;
		const existing = this._pairIds.get(pairKey);

		if (existing !== undefined) {
			return { pairId: existing, isNew: false };
		}

		const pairId = this._pairShapes.push(shapeIndex) - 1;

		this._pairFocusNodes.push(focusNode);
		this._pairIds.set(pairKey, pairId);

		const pairs = this._pairsByFocusNode.get(focusKey);

		if (pairs) {
			pairs.push(pairId);
		} else {
			this._pairsByFocusNode.set(focusKey, [pairId]);
		}

		return { pairId, isNew: true };
	}

	/**
	 * Removes a pair with its results and records.
	 * @param pairId The id of the pair.
	 * @param focusKey The key of its focus node.
	 */
	private _removePair(pairId: number, focusKey: string): void {
		const pairs = this._pairsByFocusNode.get(focusKey)!;

		pairs.splice(pairs.indexOf(pairId), 1);

		if (pairs.length === 0) {
			this._pairsByFocusNode.delete(focusKey);
		}

		this._pairIds.delete(this._pairShapes[pairId] + TermKey.SEPARATOR + focusKey);
		this._pairFocusNodes[pairId] = undefined;
		this._results.delete(pairId);
		this.dependencies.remove(pairId);
	}
}
