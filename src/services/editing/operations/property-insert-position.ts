import { PredicateGroup, SubjectBlock } from '../statement-model';

/**
 * Where a predicate the subject does not carry yet is written: into a block, before one of its
 * groups, or after its last group.
 */
export interface PropertyInsertPosition {
	/**
	 * The block the statement is written into, which also decides its graph.
	 */
	block: SubjectBlock;

	/**
	 * The group the statement is written before, with the comments above it; after the last group
	 * of the block when absent.
	 */
	before?: PredicateGroup;
}
