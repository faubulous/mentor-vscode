import { BlankNode, NamedNode } from '@rdfjs/types';
import { termToString } from 'rdf-string';
import { IToken } from '@faubulous/mentor-rdf-parsers';
import { splitCommentRuns, tokenEnd } from '@src/utilities/tokens';
import { CommentAttribution } from '@src/services/resource/comment-attribution';
import { TextEditSpec } from '@src/utilities/text-edits';
import { lineStartOffset } from '@src/utilities/string';
import { EditOperation } from '../edit-operation';
import { EditPlan, createPlan } from '../edit-plan';
import { EditRejectionError } from '../edit-rejection';
import { SynthesisContext } from '../synthesis-context';
import { BlockPlacement } from './block-placement';
import { ValueOperations } from './value-operations';

/**
 * The `moveResource` operation of the edit contract.
 */
type MoveResourceOperation = Extract<EditOperation, { op: 'moveResource' }>;

/**
 * The `moveResourceTo` operation of the edit contract.
 */
type MoveResourceToOperation = Extract<EditOperation, { op: 'moveResourceTo' }>;

/**
 * The `moveComment` operation of the edit contract.
 */
type MoveCommentOperation = Extract<EditOperation, { op: 'moveComment' }>;

/**
 * A part of the top level of a document, as the form shows it as a block of its own: a run of the
 * comments above a resource or closing the document, or the block of statements of a resource.
 */
interface TopLevelPart {
	/**
	 * Tells a run of comments from the statements of a resource.
	 */
	kind: 'run' | 'statements';

	/**
	 * The resource the part belongs to; `undefined` for a run closing the document.
	 */
	subject?: NamedNode | BlankNode;

	/**
	 * The index of a run among the runs above its resource or closing the document.
	 */
	run?: number;

	/**
	 * Where the part starts in the text.
	 */
	start: number;

	/**
	 * Where the part ends in the text: after the last comment of a run, or after the terminator of
	 * the statements and the comment that ends their last line.
	 */
	end: number;
}

/**
 * Moves resources and comments of their own one place among the parts of the top level of a
 * Turtle or TriG document: a part changes places with its neighbour, and the blank lines between
 * them stay where they are. The statements stay the same, so the plans expect no change of them.
 */
export class BlockMoveOperations {
	/**
	 * Create the operations of one user action.
	 * @param _context The shared state of the action.
	 */
	constructor(private readonly _context: SynthesisContext) { }

	/**
	 * Move a resource one place up or down among the resources: its statements, with the runs of
	 * comments above them, change places with those of the resource next to it.
	 * @param operation The resource and the direction.
	 * @returns The plan.
	 * @throws {EditRejectionError} If the resource is not described at the top level, either
	 * resource is described in more than one block, no resource stands next to it, or more than blank
	 * lines stand between them.
	 */
	moveResource(operation: MoveResourceOperation): EditPlan {
		const parts = this._partsOf();
		const own = parts.find(part => part.kind === 'statements' && part.subject?.equals(operation.subject));

		if (!own) {
			throw new EditRejectionError({ kind: 'resourceGone' });
		}

		const resources = parts.filter(part => part.kind === 'statements');
		const neighbour = resources[resources.indexOf(own) + (operation.direction === 'up' ? -1 : 1)];

		if (!neighbour?.subject) {
			throw new EditRejectionError({ kind: 'notMovable' });
		}

		this._requireOneBlock(operation.subject);
		this._requireOneBlock(neighbour.subject);

		const ownRange = _withRunsAbove(parts, own);
		const neighbourRange = _withRunsAbove(parts, neighbour);

		return createPlan({ edits: [this._swap(...(operation.direction === 'up' ? [neighbourRange, ownRange] as const : [ownRange, neighbourRange] as const))] });
	}

	/**
	 * Move a resource, with the runs of comments above it, to another place among the resources:
	 * its text goes where a new resource would be written, a blank line apart from what is around
	 * it, and the blank lines after it where it stood go with it.
	 * @param operation The resource and where it goes.
	 * @returns The plan.
	 * @throws {EditRejectionError} If the resource is not described at the top level, is described
	 * in more than one block, the resource it goes before is not described at the top level, or the
	 * place is where the resource stands already.
	 */
	moveResourceTo(operation: MoveResourceToOperation): EditPlan {
		const { model } = this._context;
		const parts = this._partsOf();
		const own = parts.find(part => part.kind === 'statements' && part.subject?.equals(operation.subject));

		if (!own) {
			throw new EditRejectionError({ kind: 'resourceGone' });
		}

		this._requireOneBlock(operation.subject);

		const range = _withRunsAbove(parts, own);
		const removed = _removedRange(model.text, parts, range);
		const placement = new BlockPlacement(this._context);
		const target = operation.before ? placement.offsetBefore(operation.before, operation.run) : model.text.length;

		// A place inside the moved text, or right before or after it, leaves the resource where it is.
		if (target >= removed.start && target <= (parts.find(part => part.start >= range.end)?.start ?? model.text.length)) {
			throw new EditRejectionError({ kind: 'notMovable' });
		}

		const block = model.text.slice(range.start, range.end);
		const insert = operation.before ? placement.insertBefore(operation.before, operation.run, indent => indent + block) : placement.insertAtEnd(block);

		return createPlan({ edits: [{ start: removed.start, end: removed.end, newText: '' }, insert] });
	}

	/**
	 * Move a run of comments one place up or down: it changes places with the run or the statements
	 * of a resource next to it.
	 * @param operation The run and the direction.
	 * @returns The plan.
	 * @throws {EditRejectionError} If the run is not written in the document, nothing stands next to
	 * it, or more than blank lines stand between them.
	 */
	moveComment(operation: MoveCommentOperation): EditPlan {
		const parts = this._partsOf();
		const at = operation.at;
		const own = parts.find(part => part.kind === 'run' && part.run === at.run && (at.kind === 'document' ? part.subject === undefined : part.subject?.equals(at.subject) === true));

		if (!own) {
			throw new EditRejectionError({ kind: 'commentGone' });
		}

		const neighbour = parts[parts.indexOf(own) + (operation.direction === 'up' ? -1 : 1)];

		if (!neighbour) {
			throw new EditRejectionError({ kind: 'notMovable' });
		}

		return createPlan({ edits: [this._swap(...(operation.direction === 'up' ? [neighbour, own] as const : [own, neighbour] as const))] });
	}

	/**
	 * The parts of the top level of the document in the order they are written: for each resource
	 * described there, the runs of the comments above it and its statements, then the runs closing
	 * the document.
	 * @returns The parts.
	 */
	private _partsOf(): TopLevelPart[] {
		const { model } = this._context;
		const attribution = new CommentAttribution(model.quadContexts, model.tokens);
		const values = new ValueOperations(this._context);
		const seen = new Set<string>();
		const parts: TopLevelPart[] = [];

		for (const block of model.blocks.filter(candidate => !candidate.nested)) {
			const subject = block.subject as NamedNode | BlankNode;
			const key = termToString(subject);

			if (!seen.has(key)) {
				seen.add(key);
				parts.push(...splitCommentRuns(attribution.resourceComments(subject)).map((run, index) => _runPart(run, index, subject)));
			}

			parts.push({ kind: 'statements', subject, start: block.start, end: values.blockRange(block).end });
		}

		parts.push(...splitCommentRuns(attribution.documentComments()).map((run, index) => _runPart(run, index, undefined)));

		return parts.sort((first, second) => first.start - second.start);
	}

	/**
	 * Require a resource to be described in one block, which moves as a whole.
	 * @param subject The resource.
	 * @throws {EditRejectionError} If it is described in more than one.
	 */
	private _requireOneBlock(subject: NamedNode | BlankNode): void {
		if ((this._context.model.blocksBySubject.get(termToString(subject))?.length ?? 0) > 1) {
			throw new EditRejectionError({ kind: 'notMovable' });
		}
	}

	/**
	 * The edit that makes two ranges of the text change places, keeping what stands between them.
	 * @param upper The range written first.
	 * @param lower The range written after it.
	 * @returns The edit.
	 * @throws {EditRejectionError} If more than blank lines stand between them.
	 */
	private _swap(upper: { start: number; end: number }, lower: { start: number; end: number }): TextEditSpec {
		const { text } = this._context.model;
		const between = text.slice(upper.end, lower.start);

		if (between.trim() !== '') {
			throw new EditRejectionError({ kind: 'notMovable' });
		}

		return {
			start: upper.start,
			end: lower.end,
			newText: text.slice(lower.start, lower.end) + between + text.slice(upper.start, upper.end)
		};
	}
}

/**
 * The part of a run of comments.
 * @param run The comment tokens of the run.
 * @param index The index of the run among the runs above its resource or closing the document.
 * @param subject The resource the run stands above, `undefined` for a run closing the document.
 * @returns The part.
 */
function _runPart(run: readonly IToken[], index: number, subject: NamedNode | BlankNode | undefined): TopLevelPart {
	return { kind: 'run', subject, run: index, start: run[0].startOffset, end: tokenEnd(run[run.length - 1]) };
}

/**
 * The text a resource that moves away leaves: its lines, with the blank lines up to the part after
 * it; the last part of the document takes the line breaks before it instead, so the document still
 * ends as it did.
 * @param text The text of the document.
 * @param parts The parts of the top level.
 * @param range The range of the statements of the resource with the runs of comments above them.
 * @returns The range to remove.
 */
function _removedRange(text: string, parts: readonly TopLevelPart[], range: { start: number; end: number }): { start: number; end: number } {
	const next = parts.find(part => part.start >= range.end);
	const previous = parts.filter(part => part.end <= range.start).pop();

	if (next) {
		return { start: lineStartOffset(text, range.start), end: lineStartOffset(text, next.start) };
	}

	return { start: previous ? previous.end : lineStartOffset(text, range.start), end: range.end };
}

/**
 * The range of the statements of a resource with the runs of comments above them.
 * @param parts The parts of the top level.
 * @param statements The part of the statements.
 * @returns The range.
 */
function _withRunsAbove(parts: readonly TopLevelPart[], statements: TopLevelPart): { start: number; end: number } {
	const runs = parts.filter(part => part.kind === 'run' && part.subject?.equals(statements.subject!) === true);

	return { start: runs[0]?.start ?? statements.start, end: statements.end };
}
