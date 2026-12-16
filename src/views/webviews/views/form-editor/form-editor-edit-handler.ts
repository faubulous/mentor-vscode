import * as vscode from 'vscode';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { IDocumentTokenSource } from '@src/services/document/document-token-source.interface';
import { EditOperation } from '@src/services/editing/edit-operation';
import { EditProblem } from '@src/services/editing/edit-problem';
import { isEditRejection } from '@src/services/editing/edit-rejection';
import { EditSynthesizer } from '@src/services/editing/edit-synthesizer';
import { EditVerifier, VerifiedEdit } from '@src/services/editing/edit-verifier';
import { StyleFallback } from '@src/services/editing/local-style';
import { SynthesisInput } from '@src/services/editing/synthesis-context';
import { getConfig } from '@src/utilities/vscode/config';
import { toWorkspaceEdit } from '@src/utilities/vscode/edit';
import { ReadOnlyReason } from './form-editor-model';
import { getFormReadOnlyReason } from './form-editor-read-only';
import { QuadContextCache } from './quad-context-cache';

/**
 * An edit request as received from the webview.
 */
export interface EditRequest {
	/**
	 * The identifier the webview gave the edit, echoed in the answer.
	 */
	editId: string;

	/**
	 * The document version the operations were built against.
	 */
	baseVersion: number;

	/**
	 * The operations of one user action.
	 */
	operations: EditOperation[];
}

/**
 * What the handler needs to carry out a request.
 */
export interface EditHandlerContext {
	/**
	 * The document being edited.
	 */
	document: vscode.TextDocument;

	/**
	 * The context of the document.
	 */
	context: TurtleDocument;

	/**
	 * Delivers the parse of the edited text, so that the triples of the document follow it.
	 */
	tokenSource?: IDocumentTokenSource;

	/**
	 * The quad contexts the snapshot was built from, shared with the edit; read anew when absent.
	 */
	quadContexts?: QuadContextCache;
}

/**
 * The outcome of an edit request.
 */
export type EditOutcome =
	| { ok: true; version: number }
	| { ok: false; problem: EditProblem; detail?: string };

/**
 * Carries an edit request from the webview through synthesis, verification and application. The
 * document takes over the parse of the edited text the verification made, so the form never waits
 * for the debounced parse, and the text is parsed only once. Every request is applied as one
 * workspace edit, so it is one undo step.
 */
export class FormEditorEditHandler {
	/**
	 * Apply an edit request.
	 * @param request The request from the webview.
	 * @param handlerContext The document and its context.
	 * @returns The outcome of the request.
	 */
	async handle(request: EditRequest, handlerContext: EditHandlerContext): Promise<EditOutcome> {
		const { document } = handlerContext;

		if (request.baseVersion !== document.version) {
			return _reject({ kind: 'staleVersion' }, 'The document changed before the edit was applied.');
		}

		const input = this.readInput(handlerContext);

		if (typeof input === 'string') {
			return _reject({ kind: input === 'syntaxErrors' ? 'syntaxErrors' : 'readOnly' });
		}

		const plan = new EditSynthesizer(input).synthesize(request.operations);

		if (isEditRejection(plan)) {
			return _reject(plan.problem);
		}

		const verification = new EditVerifier(input, handlerContext.context.createBlankNodeIdGenerator()).verify(plan);

		if (!verification.ok) {
			return _reject({ kind: 'verificationFailed' }, verification.message);
		}

		if (document.version !== request.baseVersion) {
			return _reject({ kind: 'staleVersion' }, 'The document changed while the edit was prepared.');
		}

		const applied = await vscode.workspace.applyEdit(toWorkspaceEdit(document, plan.edits));

		if (!applied) {
			return _reject({ kind: 'notApplied' }, 'VS Code did not apply the edit.');
		}

		if (document.getText() !== verification.text) {
			return _reject({ kind: 'notApplied' }, 'The document changed while the edit was applied.');
		}

		this._adoptVerifiedParse(handlerContext, verification);

		return { ok: true, version: document.version };
	}

	/**
	 * Read the document as an edit reads it, from tokens of its current text.
	 * @param handlerContext The document and its context.
	 * @returns The input of an edit, or why the document cannot be edited.
	 */
	readInput(handlerContext: EditHandlerContext): SynthesisInput | ReadOnlyReason {
		const { document, context, quadContexts } = handlerContext;
		const text = document.getText();

		this.ensureFreshTokens(handlerContext, text);

		// Decided on the parse of the text the edit is applied to, not on the diagnostics, which
		// may still describe an earlier text.
		const readOnly = getFormReadOnlyReason(text, context.getSyntaxErrors(text));

		if (readOnly) {
			return readOnly;
		}

		return {
			text,
			tokens: context.tokens,
			quadContexts: quadContexts ? quadContexts.get(context) : context.getQuadContexts(),
			namespaces: context.namespaces,
			syntax: context.syntax,
			style: _styleFallback(document)
		};
	}

	/**
	 * Make sure the context tokens belong to the current text, which they do not while the
	 * debounced parse of a recent keystroke is still pending.
	 * @param handlerContext The document and its context.
	 * @param text The current text of the document.
	 */
	ensureFreshTokens(handlerContext: EditHandlerContext, text: string): void {
		if (!handlerContext.context.getParseResult(text)) {
			this._refreshTokens(handlerContext, text);
		}
	}

	/**
	 * Make the parse of the edited text the verification made that of the document: its tokens,
	 * lexed with the blank node identifiers of the document, become those of the context, and its
	 * quad contexts those the snapshot is built from, which saves parsing the text again. The parse
	 * is delivered as the token source delivers one, so the triples of the document follow it.
	 * @param handlerContext The document and its context.
	 * @param verification The parse of the edited text.
	 */
	private _adoptVerifiedParse(handlerContext: EditHandlerContext, verification: VerifiedEdit): void {
		const { document, context, tokenSource, quadContexts } = handlerContext;

		context.adoptTokens(verification.text, verification.tokens);
		quadContexts?.adopt(verification.tokens, verification.quadContexts);
		tokenSource?.deliverTokens(document.uri.toString(), context.tokens);
	}

	/**
	 * Re-parse the document now, through the token source when there is one so the triple store
	 * follows, or directly on the context otherwise.
	 * @param handlerContext The document and its context.
	 * @param text The text to parse.
	 */
	private _refreshTokens(handlerContext: EditHandlerContext, text: string): void {
		const { document, context, tokenSource } = handlerContext;

		if (!tokenSource?.refreshTokens(document.uri.toString())) {
			context.parse(text);
		}
	}
}

/**
 * Build a rejection outcome.
 * @param problem What went wrong, which the webview puts into words.
 * @param detail What the host knows beyond the problem, for the log.
 * @returns The outcome.
 */
function _reject(problem: EditProblem, detail?: string): EditOutcome {
	return { ok: false, problem, detail };
}

/**
 * Read the editor settings that decide how inserted text is indented when the document gives no
 * hint of its own.
 * @param document The document being edited.
 * @returns The style fallback.
 */
function _styleFallback(document: vscode.TextDocument): StyleFallback {
	const configuration = vscode.workspace.getConfiguration('editor', document.uri);
	const tabSize = Number(configuration?.get?.('tabSize') ?? 4);

	return {
		tabSize: Number.isFinite(tabSize) && tabSize > 0 ? tabSize : 4,
		insertSpaces: configuration?.get?.('insertSpaces') !== false,
		eol: document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n',
		sortPrefixes: getConfig().get<string>('prefixes.prefixDefinitionMode') !== 'Append'
	};
}
