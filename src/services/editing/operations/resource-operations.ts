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
import { PastedStatementReader } from '../pasted-statement-reader';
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
 * The `pasteResources` operation of the edit contract.
 */
type PasteResourcesOperation = Extract<EditOperation, { op: 'pasteResources' }>;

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

		const write = (indent: string): string => this._writeBlock(operation, indent);
		const edit = operation.before ? this._insertBefore(operation.before, operation.run, write) : this._insertAtEnd(write(''));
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
	 * Write pasted Turtle as it is, in a block of its own where {@link addResource} writes a new
	 * resource. Each statement the text states, read with the prefixes the document declares, is
	 * expected to be added.
	 * @param operation The operation.
	 * @returns The plan writing the text.
	 * @throws {EditRejectionError} If the text states nothing, or the resource it goes before is not
	 * described at the top level.
	 */
	pasteResources(operation: PasteResourcesOperation): EditPlan {
		const quads = new PastedStatementReader(this._context.namespaces).read(operation.text);

		if (!quads) {
			throw new EditRejectionError({ kind: 'unreadablePaste' });
		}

		const text = operation.text.trim();
		const write = (indent: string): string => text.split(/\r?\n/).map(line => `${indent}${line}`).join(this._context.style.eol);
		const edit = operation.before ? this._insertBefore(operation.before, operation.run, write) : this._insertAtEnd(write(''));
		const expectedChanges = quads.map(quad => ({ subject: quad.subject, predicate: quad.predicate.value, object: quad.object, graph: RdfDataFactory.defaultGraph(), delta: 1 }));

		return createPlan({ edits: [edit], expectedChanges });
	}

	/**
	 * The edit writing a new block above a resource: above the comments over it, or before the run
	 * of them given, or below them where a run past the last is given.
	 * @param before The resource the block goes before.
	 * @param run The run of the comments over the resource the block goes before.
	 * @param write Writes the block with an indentation on each line.
	 * @returns The edit.
	 * @throws {EditRejectionError} If the resource it goes before is not described at the top level.
	 */
	private _insertBefore(before: NamedNode | BlankNode, run: number | undefined, write: (indent: string) => string): TextEditSpec {
		const { model, style } = this._context;
		const attribution = new CommentAttribution(model.quadContexts, model.tokens);
		const first = attribution.firstStatementOf(before);
		const block = new StatementLocator(model).blocksOf(before).find(candidate => !candidate.nested);

		if (!first || !block) {
			throw new EditRejectionError({ kind: 'resourceGone' });
		}

		const runs = splitCommentRuns(attribution.resourceComments(before));
		const offset = runs[run ?? 0]?.[0].startOffset ?? first.subjectToken.startOffset;

		return insertParagraphBefore(model.text, offset, style.eol, write);
	}

	/**
	 * The edit writing a new block at the end of the document, a blank line after what is there.
	 * @param block The text of the block.
	 * @returns The edit.
	 */
	private _insertAtEnd(block: string): TextEditSpec {
		const { model, style } = this._context;
		const end = model.text.length;

		return { start: end, end, newText: getParagraphPrefixAtEnd(model.text, style.eol) + block + style.eol };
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
