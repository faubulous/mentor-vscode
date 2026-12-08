import { BlankNode, NamedNode } from '@rdfjs/types';
import { termToString } from 'rdf-string';
import { RDF } from '@faubulous/mentor-rdf';
import { TextEditSpec, getParagraphPrefixAtEnd, insertParagraphBefore } from '@src/utilities/text-edits';
import { splitCommentRuns } from '@src/utilities/tokens';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { CommentAttribution } from '@src/services/resource/comment-attribution';
import { EditOperation } from '../edit-operation';
import { EditPlan, createPlan } from '../edit-plan';
import { EditRejectionError } from '../edit-rejection';
import { StatementLocator } from '../statement-locator';
import { SynthesisContext } from '../synthesis-context';
import { ValueOperations } from './value-operations';

/**
 * The `removeResource` operation of the edit contract.
 */
type RemoveResourceOperation = Extract<EditOperation, { op: 'removeResource' }>;

/**
 * The `addResource` operation of the edit contract.
 */
type AddResourceOperation = Extract<EditOperation, { op: 'addResource' }>;

/**
 * Edits that concern a resource as a whole rather than its properties.
 */
export class ResourceOperations {
	/**
	 * Create the operations of one user action.
	 * @param _context The shared state of the action.
	 */
	constructor(private readonly _context: SynthesisContext) { }

	/**
	 * Remove a resource described at the top level of the document: every block of statements about
	 * it goes as a whole, with the blank nodes written in it and the comments directly above it, and
	 * every statement it held is expected to be gone. Statements of other resources that refer to
	 * it stay.
	 * @param operation The operation.
	 * @returns The plan removing the blocks.
	 * @throws {EditRejectionError} If the document describes no such resource, or describes it inside
	 * another resource, which removing a value of that resource does instead.
	 */
	removeResource(operation: RemoveResourceOperation): EditPlan {
		const subject: NamedNode | BlankNode = operation.subject;
		const blocks = new StatementLocator(this._context.model).blocksOf(subject);

		if (blocks.length === 0) {
			throw new EditRejectionError({ kind: 'resourceGone' });
		}

		if (blocks.some(block => block.nested)) {
			throw new EditRejectionError({ kind: 'nodesNotSupported' });
		}

		const values = new ValueOperations(this._context);
		const plan = createPlan({});

		for (const block of blocks) {
			for (const group of block.groups) {
				for (const object of group.objects) {
					plan.expectedChanges.push(...values.removalChanges(subject, group.predicateIri, object));
				}
			}
		}

		plan.edits.push(...values.subjectDeletions(blocks));

		return plan;
	}

	/**
	 * Describe a new resource by its types, in a block of its own a blank line apart from what is
	 * around it: above the comments over another resource, which stay with that resource, else
	 * directly above it, or at the end of the document. Each type is expected to be stated.
	 * @param operation The operation.
	 * @returns The plan writing the block.
	 * @throws {EditRejectionError} If no type is given, the document describes the resource already,
	 * or the resource it goes before is not described.
	 */
	addResource(operation: AddResourceOperation): EditPlan {
		const { model } = this._context;

		if (operation.types.length === 0) {
			throw new EditRejectionError({ kind: 'resourceWithoutTypes' });
		}

		if (model.blocksBySubject.has(termToString(operation.subject))) {
			throw new EditRejectionError({ kind: 'resourceTaken' });
		}

		const edit = operation.before ? this._insertBefore(operation.before, operation) : this._insertAtEnd(operation);
		const expectedChanges = operation.types.map(type => ({
			subject: operation.subject,
			predicate: RDF.type,
			object: type,
			graph: RdfDataFactory.defaultGraph(),
			delta: 1
		}));

		return createPlan({ edits: [edit], expectedChanges });
	}

	/**
	 * The edit writing a new resource above another: above the comments over it, or before the run
	 * of them the operation names, or below them where it names a run past the last.
	 * @param before The resource the new one goes before.
	 * @param operation The new resource.
	 * @returns The edit.
	 * @throws {EditRejectionError} If the resource it goes before is not described at the top level.
	 */
	private _insertBefore(before: NamedNode | BlankNode, operation: AddResourceOperation): TextEditSpec {
		const { model, style } = this._context;
		const attribution = new CommentAttribution(model.quadContexts, model.tokens);
		const first = attribution.firstStatementOf(before);
		const block = new StatementLocator(model).blocksOf(before).find(candidate => !candidate.nested);

		if (!first || !block) {
			throw new EditRejectionError({ kind: 'resourceGone' });
		}

		const runs = splitCommentRuns(attribution.resourceComments(before));
		const offset = runs[operation.run ?? 0]?.[0].startOffset ?? first.subjectToken.startOffset;

		return insertParagraphBefore(model.text, offset, style.eol, indent => this._writeBlock(operation, indent));
	}

	/**
	 * The edit writing a new resource at the end of the document, a blank line after what is there.
	 * @param operation The new resource.
	 * @returns The edit.
	 */
	private _insertAtEnd(operation: AddResourceOperation): TextEditSpec {
		const { model, style } = this._context;
		const end = model.text.length;

		return { start: end, end, newText: getParagraphPrefixAtEnd(model.text, style.eol) + this._writeBlock(operation, '') + style.eol };
	}

	/**
	 * Write the statements of a new resource: one block stating its types where the syntax
	 * abbreviates, else one line per type.
	 * @param operation The new resource.
	 * @param indent The indentation of each line.
	 * @returns The text, without a line break at its end.
	 */
	private _writeBlock(operation: AddResourceOperation, indent: string): string {
		const { writer, style } = this._context;
		const subject = writer.writeSubject(operation.subject);
		const predicate = writer.writePredicate(RDF.type);
		const types = operation.types.map(type => writer.writeIri(type.value));

		if (writer.abbreviates) {
			return `${indent}${subject} ${predicate} ${types.join(', ')} .`;
		}

		return types.map(type => `${indent}${subject} ${predicate} ${type} .`).join(style.eol);
	}
}
