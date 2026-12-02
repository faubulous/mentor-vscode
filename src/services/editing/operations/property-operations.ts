import { EditOperation } from '../edit-operation';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { EditPlan, createPlan, netExpectedChanges } from '../edit-plan';
import { EditRejectionError } from '../edit-rejection';
import { PredicateGroup, SubjectBlock } from '../statement-model';
import { PropertyInsertPosition } from './property-insert-position';
import { PropertyOrderWriter } from './property-order-writer';
import { ValueOperations } from './value-operations';
import { ValueListOperations } from './value-list-operations';
import { StatementValue } from '../statement-value';
import { StatementLocator } from '../statement-locator';
import { SynthesisContext } from '../synthesis-context';
import { TextEditSpec } from '@src/utilities/text-edits';
import { tokenEnd } from '@src/utilities/tokens';

/**
 * The `setPredicate` operation of the edit contract.
 */
type SetPredicateOperation = Extract<EditOperation, { op: 'setPredicate' }>;

/**
 * The `moveProperty` operation of the edit contract.
 */
type MovePropertyOperation = Extract<EditOperation, { op: 'moveProperty' }>;

/**
 * The `moveValue` operation of the edit contract.
 */
type MoveValueOperation = Extract<EditOperation, { op: 'moveValue' }>;

/**
 * Adds, renames and deletes the predicates of a subject.
 */
export class PropertyOperations {
	/**
	 * Create the operations of one user action.
	 * @param _context The shared state of the action.
	 */
	constructor(private readonly _context: SynthesisContext) { }

	/**
	 * The block a predicate the subject does not carry yet is written into: the brackets of a blank
	 * node written inside another resource, else the last block of the subject.
	 * @param subject The subject.
	 * @returns The block.
	 * @throws {EditRejectionError} If the subject has no block in the document.
	 */
	newPropertyBlock(subject: NamedNode | BlankNode): SubjectBlock {
		const blocks = new StatementLocator(this._context.model).blocksOf(subject);

		return blocks.find(candidate => candidate.nested) ?? blocks[blocks.length - 1];
	}

	/**
	 * Where a predicate the subject does not carry yet is written: next to the predicate a position
	 * names, before its first group or after its last, in the block of that group; else after the
	 * last predicate of the block {@link newPropertyBlock} names.
	 * @param subject The subject.
	 * @param position The predicate the new one is written next to, and on which side.
	 * @returns The insert position.
	 * @throws {EditRejectionError} If the subject has no block in the document.
	 */
	getPropertyInsertPosition(subject: NamedNode | BlankNode, position?: { target: string; placement: 'before' | 'after' }): PropertyInsertPosition {
		const found = position ? this._groupsOf(subject, position.target) : [];

		if (!position || found.length === 0) {
			return { block: this.newPropertyBlock(subject) };
		}

		if (position.placement === 'before') {
			return { block: found[0].block, before: found[0].group };
		}

		const { block, group } = found[found.length - 1];

		return { block, before: block.groups[block.groups.indexOf(group) + 1] };
	}

	/**
	 * Add a statement with a predicate the subject does not carry yet: before a group of a block,
	 * above the comments of that group, or after the last predicate of the block. A nested block
	 * written on one line stays on one line; anything else puts the predicate on a line of its own,
	 * indented like its neighbours. A predicate the subject already carries is handled by the value
	 * operations, which append to its list instead.
	 * @param insertPosition Where the statement is written.
	 * @param predicateIri The IRI of the predicate.
	 * @param written The values as they are to appear in the text.
	 * @returns The edit inserting the statement.
	 */
	newProperty(insertPosition: PropertyInsertPosition, predicateIri: string, written: string): TextEditSpec {
		const predicate = this._context.writer.writePredicate(predicateIri);
		const { block, before } = insertPosition;

		if (!before) {
			return { start: block.end, end: block.end, newText: `${this._separator(block)}${predicate} ${written}` };
		}

		const start = before.leadingComments[0]?.startOffset ?? before.start;
		const separator = this._separator(block).trimStart();

		return { start, end: start, newText: `${predicate} ${written} ${separator}` };
	}

	/**
	 * Write the values of a predicate under another predicate: the predicate of every statement
	 * of it is rewritten, the objects stay as they are.
	 * @param operation The predicate and its replacement.
	 * @returns The plan rewriting the predicates, or an empty plan when the predicate stays.
	 * @throws {EditRejectionError} If the subject does not carry the predicate, already carries the new one, or the new one is not a valid IRI.
	 */
	setPredicate(operation: SetPredicateOperation): EditPlan {
		const context = this._context;

		if (operation.newPredicate === operation.predicate) {
			return createPlan({});
		}

		const groups = this.findPredicateGroups(operation.subject, operation.predicate).map(({ group }) => group);
		const carried = new StatementLocator(context.model).blocksOf(operation.subject).some(block => block.groups.some(group => group.predicateIri === operation.newPredicate));

		if (carried) {
			throw new EditRejectionError({ kind: 'predicateTaken' });
		}

		const written = context.writer.writePredicate(operation.newPredicate);
		const edits = groups.map(group => ({ start: group.predicateToken.startOffset, end: tokenEnd(group.predicateToken), newText: written }));
		const subject = operation.subject;
		const objects = groups.flatMap(group => group.objects);

		return createPlan({
			edits,
			expectedChanges: netExpectedChanges(objects.flatMap(object => [
				{ subject, predicate: operation.predicate, object: object.quad.object, graph: object.quad.graph, delta: -1 },
				{ subject, predicate: operation.newPredicate, object: object.quad.object, graph: object.quad.graph, delta: 1 }
			]))
		});
	}

	/**
	 * Write the statement of a predicate before or after the statement of another predicate of the
	 * subject, with its comments, as {@link PropertyOrderWriter} writes it. The statements stay
	 * the same, so the plan expects no change of them.
	 * @param operation The predicate, the predicate it moves next to and on which side.
	 * @returns The plan, or an empty plan when the order stays.
	 * @throws {EditRejectionError} If the subject does not carry either predicate, or either is written more than once or both not in the same block.
	 */
	moveProperty(operation: MovePropertyOperation): EditPlan {
		if (operation.predicate === operation.target) {
			return createPlan({});
		}

		const moved = this._onlyGroupOf(operation.subject, operation.predicate);
		const target = this._onlyGroupOf(operation.subject, operation.target);

		if (moved.block !== target.block) {
			throw new EditRejectionError({ kind: 'separateBlocks' });
		}

		const order = moved.block.groups.filter(group => group !== moved.group);
		const index = order.indexOf(target.group) + (operation.placement === 'after' ? 1 : 0);

		order.splice(index, 0, moved.group);

		return createPlan({ edits: new PropertyOrderWriter(this._context, moved.block).write(order) });
	}

	/**
	 * Move a written value of a predicate before or after another: within their statement, by
	 * writing the values of the predicate in the new order; out of a statement of its own, by moving
	 * that statement, with the comments written above it, next to the statement of the other value.
	 * @param operation The operation.
	 * @returns The plan.
	 * @throws {EditRejectionError} If a value is not written under the predicate, the moved value
	 * shares its statement with others while the other value is written in another statement, the
	 * statements are written in separate blocks, or comments stand between the values of one
	 * statement.
	 */
	moveValue(operation: MoveValueOperation): EditPlan {
		const { subject, predicate, anchor, target, placement } = operation;
		const groups = this._groupsOf(subject, predicate);
		const moved = groups.find(({ group }) => group.objects.some(object => object.start === anchor));
		const other = groups.find(({ group }) => group.objects.some(object => object.start === target));

		if (!moved || !other) {
			throw new EditRejectionError({ kind: 'valueMoved' });
		}

		if (anchor === target) {
			return createPlan({});
		}

		if (moved.group === other.group) {
			return new ValueListOperations(this._context).setValues({ op: 'setValues', subject, predicate, values: _valuesMoved(groups.flatMap(({ group }) => group.objects.map(object => object.start)), anchor, target, placement) });
		}

		if (moved.group.objects.length > 1) {
			throw new EditRejectionError({ kind: 'separateStatements' });
		}

		if (moved.block !== other.block) {
			throw new EditRejectionError({ kind: 'separateBlocks' });
		}

		const order = moved.block.groups.filter(group => group !== moved.group);

		order.splice(order.indexOf(other.group) + (placement === 'after' ? 1 : 0), 0, moved.group);

		return createPlan({ edits: new PropertyOrderWriter(this._context, moved.block).write(order) });
	}

	/**
	 * Find the one group of a predicate of a subject.
	 * @param subject The subject.
	 * @param predicate The predicate.
	 * @returns The group with the block holding it.
	 * @throws {EditRejectionError} If the subject does not carry the predicate, or writes it more than once.
	 */
	private _onlyGroupOf(subject: NamedNode | BlankNode, predicate: string): { block: SubjectBlock; group: PredicateGroup } {
		const found = this.findPredicateGroups(subject, predicate);

		if (found.length === 0) {
			throw new EditRejectionError({ kind: 'predicateGone' });
		}

		if (found.length > 1) {
			throw new EditRejectionError({ kind: 'separateBlocks' });
		}

		return found[0];
	}

	/**
	 * The text between the last statement of a block and a new predicate.
	 * @param block The block the predicate goes into.
	 * @returns The separator text.
	 */
	private _separator(block: SubjectBlock): string {
		const context = this._context;

		if (block.nested && context.styleDetector.isSingleLineBlock(block)) {
			return ' ; ';
		}

		return ` ;${context.style.eol}${context.styleDetector.predicateIndentFor(block)}`;
	}

	/**
	 * Remove a predicate with all its values from every block of the subject, as
	 * {@link ValueOperations.groupDeletions} removes groups: a block that loses all its groups goes
	 * with its comments, unless no block of the subject would keep a statement.
	 * @param subject The subject.
	 * @param predicate The IRI of the predicate to remove.
	 * @returns The plan removing the groups.
	 * @throws {EditRejectionError} If the subject does not carry the predicate, or the predicate holds the last statements about the subject.
	 */
	deleteProperty(subject: NamedNode | BlankNode, predicate: string): EditPlan {
		const context = this._context;

		const groups = this.findPredicateGroups(subject, predicate);
		const plan = createPlan({});
		const values = new ValueOperations(context);
		const byBlock = new Map<SubjectBlock, PredicateGroup[]>();

		for (const { block, group } of groups) {
			byBlock.set(block, [...(byBlock.get(block) ?? []), group]);

			for (const object of group.objects) {
				plan.expectedChanges.push(...values.removalChanges(subject, predicate, object));
			}
		}

		plan.edits.push(...values.groupDeletions(byBlock));

		return plan;
	}

	/**
	 * Find the groups of a predicate across the blocks of a subject, in document order.
	 * @param subject The subject whose groups to find.
	 * @param predicate The predicate of the groups.
	 * @returns The groups with the blocks holding them, none where the subject does not carry it.
	 */
	private _groupsOf(subject: NamedNode | BlankNode, predicate: string): { block: SubjectBlock; group: PredicateGroup }[] {
		return new StatementLocator(this._context.model).blocksOf(subject).flatMap(block =>
			block.groups.filter(group => group.predicateIri === predicate).map(group => ({ block, group })));
	}

	/**
	 * Find the groups of a predicate across the blocks of a subject, in document order.
	 * @param subject The subject whose groups to find.
	 * @param predicate The predicate of the groups.
	 * @returns The groups with the blocks holding them.
	 * @throws {EditRejectionError} If the subject does not carry the predicate.
	 */
	findPredicateGroups(subject: NamedNode | BlankNode, predicate: string): { block: SubjectBlock; group: PredicateGroup }[] {
		const found = this._groupsOf(subject, predicate);

		if (found.length === 0) {
			throw new EditRejectionError({ kind: 'predicateGone' });
		}

		return found;
	}
}

/**
 * The written values of a predicate with one of them moved before or after another.
 * @param anchors The anchors of the values, in document order.
 * @param anchor The anchor of the value that moves.
 * @param target The anchor of the value it moves next to.
 * @param placement Whether it goes before or after that value.
 * @returns The values in their new order.
 */
function _valuesMoved(anchors: readonly number[], anchor: number, target: number, placement: 'before' | 'after'): StatementValue[] {
	const others = anchors.filter(candidate => candidate !== anchor);

	others.splice(others.indexOf(target) + (placement === 'after' ? 1 : 0), 0, anchor);

	return others.map(candidate => ({ kind: 'existing', anchor: candidate }));
}
