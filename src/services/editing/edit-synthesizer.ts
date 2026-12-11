import { RdfToken, getBlankNodeIdFromToken } from '@faubulous/mentor-rdf-parsers';
import { findOverlappingEdits } from '@src/utilities/text-edits';
import { EditOperation } from './edit-operation';
import { EditPlan, mergePlans } from './edit-plan';
import { EditRejection, EditRejectionError } from './edit-rejection';
import { LocalStyleDetector } from './local-style-detector';
import { BlockMoveOperations } from './operations/block-move-operations';
import { CommentOperations } from './operations/comment-operations';
import { DeclarePrefixOperation, PrefixOperations } from './operations/prefix-operations';
import { PropertyOperations } from './operations/property-operations';
import { ResourceOperations } from './operations/resource-operations';
import { ValueListOperations } from './operations/value-list-operations';
import { StatementModelBuilder } from './statement-model-builder';
import { SynthesisContext, SynthesisInput } from './synthesis-context';
import { TermWriter } from './term-writer';
import { getLanguageTagSpellings } from '@faubulous/mentor-rdf-serializers';

/**
 * Turns the operations of one user action into the text edits that carry them out. The edits
 * are computed on plain strings; applying them to the document, and verifying them first, is
 * left to the caller.
 */
export class EditSynthesizer {
	/**
	 * Create a synthesizer for a document.
	 * @param _input The document the operations refer to.
	 */
	constructor(private readonly _input: SynthesisInput) { }

	/**
	 * Synthesize the operations of one user action. The prefixes they declare are declared first,
	 * wherever they are listed, so that the terms of the other operations use them.
	 * @param operations The operations to carry out together.
	 * @returns The plan, or the reason the operations cannot be applied.
	 */
	synthesize(operations: EditOperation[]): EditPlan | EditRejection {
		try {
			const context = this.createContext();
			const declarations = operations.filter((operation): operation is DeclarePrefixOperation => operation.op === 'declarePrefix');
			const others = operations.filter(operation => operation.op !== 'declarePrefix');

			// The prefixes are declared first, so that the terms the other operations write use them.
			const prefixPlan = new PrefixOperations(context).declarePrefixes(declarations);
			const plan = mergePlans([prefixPlan, ...others.map(operation => this._synthesizeOperation(context, operation))]);

			if (findOverlappingEdits(plan.edits)) {
				throw new EditRejectionError({ kind: 'overlappingEdits' });
			}

			return plan;
		} catch (error) {
			if (error instanceof EditRejectionError) {
				return error.toRejection();
			}

			throw error;
		}
	}

	/**
	 * Build the shared state of one user action.
	 * @returns The shared state.
	 */
	createContext(): SynthesisContext {
		const input = this._input;
		const model = new StatementModelBuilder(input.text, input.tokens, input.quadContexts).build();
		const styleDetector = new LocalStyleDetector(model, input.style);
		const style = styleDetector.style;
		const namespaces = { ...input.namespaces };

		const writer = new TermWriter({
			namespaces,
			syntax: input.syntax,
			useTypeKeyword: style.useTypeKeyword,
			blankNodeLabels: this._collectBlankNodeLabels(),
			languageTags: getLanguageTagSpellings(input.tokens)
		});

		return { input, model, style, styleDetector, writer, namespaces };
	}

	/**
	 * Synthesize one operation.
	 * @param context The shared state of the action.
	 * @param operation The operation to synthesize.
	 * @returns The plan of the operation.
	 * @throws {EditRejectionError} If the operation cannot be carried out.
	 */
	private _synthesizeOperation(context: SynthesisContext, operation: EditOperation): EditPlan {
		switch (operation.op) {
			case 'setValues':
				return new ValueListOperations(context).setValues(operation);
			case 'setPredicate':
				return new PropertyOperations(context).setPredicate(operation);
			case 'moveProperty':
				return new PropertyOperations(context).moveProperty(operation);
			case 'moveValue':
				return new PropertyOperations(context).moveValue(operation);
			case 'removeResource':
				return new ResourceOperations(context).removeResource(operation);
			case 'addResource':
				return new ResourceOperations(context).addResource(operation);
			case 'pasteResources':
				return new ResourceOperations(context).pasteResources(operation);
			case 'setComment':
				return new CommentOperations(context).setComment(operation);
			case 'addComment':
				return new CommentOperations(context).addComment(operation);
			case 'moveCommentTo':
				return new CommentOperations(context).moveCommentTo(operation);
			case 'moveResource':
				return new BlockMoveOperations(context).moveResource(operation);
			case 'moveResourceTo':
				return new BlockMoveOperations(context).moveResourceTo(operation);
			case 'moveComment':
				return new BlockMoveOperations(context).moveComment(operation);
			case 'renamePrefix':
				return new PrefixOperations(context).renamePrefix(operation);
			case 'removePrefix':
				return new PrefixOperations(context).removePrefix(operation);
			case 'setNamespace':
				return new PrefixOperations(context).setNamespace(operation);
			case 'movePrefix':
				return new PrefixOperations(context).movePrefix(operation);
			default:
				throw new EditRejectionError({ kind: 'unsupportedOperation', op: (operation as { op: string }).op });
		}
	}

	/**
	 * Map the identifiers of labelled blank nodes to the labels written in the document.
	 * @returns The labels by blank node identifier.
	 */
	private _collectBlankNodeLabels(): Map<string, string> {
		const labels = new Map<string, string>();

		for (const token of this._input.tokens) {
			if (token.tokenType?.name === RdfToken.BLANK_NODE_LABEL.name) {
				labels.set(getBlankNodeIdFromToken(token) ?? token.image.substring(2), token.image);
			}
		}

		return labels;
	}
}
