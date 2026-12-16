import { BlankNode, NamedNode, Quad_Graph } from '@rdfjs/types';
import { TextEditSpec, getParagraphPrefixAtEnd, insertParagraphBefore } from '@src/utilities/text-edits';
import { splitCommentRuns } from '@src/utilities/tokens';
import { CommentAttribution } from '@src/services/resource/comment-attribution';
import { EditRejectionError } from '../edit-rejection';
import { StatementLocator } from '../statement-locator';
import { SynthesisContext } from '../synthesis-context';

/**
 * Where a block of statements goes among the resources of a document: above a resource, around the
 * runs of the comments over it, or at the end of the document, a blank line apart from what is
 * around it.
 */
export class BlockPlacement {
	/**
	 * Create the placement of blocks in the document of one user action.
	 * @param _context The shared state of the action.
	 */
	constructor(private readonly _context: SynthesisContext) { }

	/**
	 * The offset a block written above a resource starts at: the start of the run of the comments
	 * over it given, or of the first run, or the resource itself, below its comments, where a run
	 * past the last is given.
	 * @param before The resource the block goes before.
	 * @param run The run of the comments over the resource the block goes before.
	 * @returns The offset.
	 * @throws {EditRejectionError} If the resource is not described at the top level.
	 */
	offsetBefore(before: NamedNode | BlankNode, run: number | undefined): number {
		const { model } = this._context;
		const attribution = new CommentAttribution(model.quadContexts, model.tokens);
		const first = attribution.firstStatementOf(before);
		const block = new StatementLocator(model).blocksOf(before).find(candidate => !candidate.nested);

		if (!first || !block) {
			throw new EditRejectionError({ kind: 'resourceGone' });
		}

		const runs = splitCommentRuns(attribution.resourceComments(before));

		return runs[run ?? 0]?.[0].startOffset ?? first.subjectToken.startOffset;
	}

	/**
	 * The graph a block written above a resource states its statements in: that of the first
	 * statement of the resource, which the block is written next to, as inside the block of a named
	 * graph of a TriG document.
	 * @param before The resource the block goes before.
	 * @returns The graph.
	 * @throws {EditRejectionError} If the resource is not described.
	 */
	graphBefore(before: NamedNode | BlankNode): Quad_Graph {
		const { model } = this._context;
		const first = new CommentAttribution(model.quadContexts, model.tokens).firstStatementOf(before);

		if (!first) {
			throw new EditRejectionError({ kind: 'resourceGone' });
		}

		return first.graph;
	}

	/**
	 * The edit writing a block above a resource, where {@link offsetBefore} places it.
	 * @param before The resource the block goes before.
	 * @param run The run of the comments over the resource the block goes before.
	 * @param write Writes the block with an indentation on each line.
	 * @returns The edit.
	 * @throws {EditRejectionError} If the resource is not described at the top level.
	 */
	insertBefore(before: NamedNode | BlankNode, run: number | undefined, write: (indent: string) => string): TextEditSpec {
		const { model, style } = this._context;

		return insertParagraphBefore(model.text, this.offsetBefore(before, run), style.eol, write);
	}

	/**
	 * The edit writing a block at the end of the document, a blank line after what is there.
	 * @param block The text of the block.
	 * @returns The edit.
	 */
	insertAtEnd(block: string): TextEditSpec {
		const { model, style } = this._context;
		const end = model.text.length;

		return { start: end, end, newText: getParagraphPrefixAtEnd(model.text, style.eol) + block + style.eol };
	}
}
