import * as vscode from 'vscode';
import type { Term } from '@rdfjs/types';
import type { Range } from 'vscode-languageserver-types';
import { IriValidationResult, SH, Uri } from "@faubulous/mentor-rdf";
import { RdfSyntax, RdfToken, IToken } from '@faubulous/mentor-rdf-parsers';
import { TermSerializer } from '@faubulous/mentor-rdf-serializers';
import { WorkspaceUri } from '@src/providers/workspace-uri';
import { IDocumentContextService } from '@src/services/document';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { ResultShape } from '@src/services/validation/result-shape';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { TurtleFeatureProvider } from '@src/languages/turtle/turtle-feature-provider';
import { getIriFromIriReference, getIriFromPrefixedName, getNamespaceDefinition, getTokenAtPosition, getTokenPosition, isPrefixTokenAtPosition } from '@src/utilities';
import { getPrefixesWithErrorCode } from '@src/utilities/vscode/diagnostic';
import { INLINE_SINGLE_USE_BLANK_NODE_CODE } from '@src/providers/linting/linters';

/**
 * Gives the results of the last IRI validation of a document.
 */
export interface IriValidationResultSource {
	/**
	 * Gives the results of the last IRI validation of a document.
	 * @param documentUri The document URI.
	 */
	getValidationResults(documentUri: string): readonly IriValidationResult[];

	/**
	 * Gives the named shape a result comes from and the shapes graph that states it.
	 * @param result A result of the last validation of a document.
	 */
	getResultShape(result: IriValidationResult): ResultShape | undefined;

	/**
	 * Gives where the diagnostic of a result is shown in its document.
	 * @param context The context of the document.
	 * @param result A result of the last validation of the document.
	 * @returns The range; none for a result about the document.
	 */
	getResultRange(context: IDocumentContext, result: IriValidationResult): Range | undefined;

	/**
	 * Indicates whether value shapes apply to a document, so that values can be generated in it.
	 * @param context The context of the document.
	 */
	hasValueShapes(context: IDocumentContext): boolean;

	/**
	 * Generates the value a `PendingValue` or `NonconformingValue` result asks for.
	 * @param context The context of the document the result is about.
	 * @param result A result of the last validation of the document.
	 * @returns The value; none when its template cannot make one yet.
	 */
	generateValue(context: IDocumentContext, result: IriValidationResult): Term | undefined;

	/**
	 * Indicates whether a result has a quick fix that writes the document, which fixing all
	 * results applies.
	 * @param result A result of the last validation of a document.
	 */
	isFixable(result: IriValidationResult): boolean;
}

/**
 * A result of the last IRI validation of a document, with the diagnostic that shows it.
 */
interface DiagnosedResult {
	/**
	 * The context of the document.
	 */
	readonly context: IDocumentContext;

	/**
	 * The result.
	 */
	readonly result: IriValidationResult;

	/**
	 * The diagnostic.
	 */
	readonly diagnostic: vscode.Diagnostic;
}

/**
 * The files a quick fix excludes a shape or a shapes graph from, with how its title names them.
 */
interface ExclusionReach {
	/**
	 * How the title of the quick fix names the files.
	 */
	readonly label: string;

	/**
	 * The files, as globs relative to the workspace root.
	 */
	readonly files: string[];
}

/**
 * A provider for RDF document code actions.
 */
export class TurtleCodeActionsProvider extends TurtleFeatureProvider implements vscode.CodeActionProvider {
	constructor(private readonly _contextService: IDocumentContextService, private readonly _iriResults?: IriValidationResultSource) {
		super();
	}

	/**
	 * The kind of the source action that adds the generated values of a document.
	 */
	public static readonly addGeneratedValuesKind = vscode.CodeActionKind.Source.append('addGeneratedValues');

	/**
	 * The kind of the source action that fixes all IRI and value results of a document, which
	 * `editor.codeActionsOnSave` can run.
	 */
	public static readonly fixAllKind = vscode.CodeActionKind.SourceFixAll.append('mentor');

	/**
	 * The kinds of code actions provided by this provider.
	 */
	public static readonly providedCodeActionKinds = [
		vscode.CodeActionKind.QuickFix,
		vscode.CodeActionKind.Refactor,
		TurtleCodeActionsProvider.addGeneratedValuesKind,
		TurtleCodeActionsProvider.fixAllKind,
	];

	async provideCodeActions(document: vscode.TextDocument, range: vscode.Range, actionContext: vscode.CodeActionContext): Promise<vscode.CodeAction[]> {
		return [
			...this._provideRefactoringActions(document, range, actionContext),
			...this._provideInlineBlankNodesActions(document),
			...this._provideFixMissingPrefixesActions(document, actionContext),
			...this._provideConformingIriActions(document, actionContext),
			...this._provideGeneratedValueActions(document, actionContext),
			...this._provideAddGeneratedValuesAction(document, actionContext),
			...this._provideFixAllActions(document, actionContext),
			...this._provideFixAllSourceAction(document, actionContext),
			...this._provideConfigurationActions(document, actionContext)
		];
	}

	/**
	 * Pairs the results of the last IRI validation of a document with the diagnostics in the action
	 * context that show them: those with the code of the result at the place it is shown.
	 * @param document An RDF document.
	 * @param actionContext The action context with the diagnostics at the range.
	 * @param code The code of the results to pair; all codes when not given.
	 */
	private _getDiagnosedResults(document: vscode.TextDocument, actionContext: vscode.CodeActionContext, code?: string): DiagnosedResult[] {
		const diagnostics = actionContext.diagnostics.filter(d => code === undefined || d.code === code);

		if (diagnostics.length === 0 || !this._iriResults) {
			return [];
		}

		const context = this._contextService.getDocumentContextFromUri(document.uri.toString());

		if (!context) {
			return [];
		}

		const result: DiagnosedResult[] = [];

		for (const validationResult of this._iriResults.getValidationResults(document.uri.toString())) {
			const range = this._iriResults.getResultRange(context, validationResult);
			const start = range?.start ?? { line: 0, character: 0 };
			const diagnostic = diagnostics.find(d => d.code === validationResult.code && d.range.start.line === start.line && d.range.start.character === start.character);

			if (diagnostic && (range || !validationResult.focusNode)) {
				result.push({ context, result: validationResult, diagnostic });
			}
		}

		return result;
	}

	/**
	 * Get quick fixes that rename a resource to the IRI its IRI shape gives it, or replace it by
	 * that IRI and keep the old one as deprecated. Only an IRI in the same namespace is offered:
	 * the rename replaces the local part.
	 * @param document An RDF document.
	 * @param actionContext The action context with the diagnostics at the range.
	 * @returns An array of code actions.
	 */
	private _provideConformingIriActions(document: vscode.TextDocument, actionContext: vscode.CodeActionContext): vscode.CodeAction[] {
		const result: vscode.CodeAction[] = [];

		for (const { context, result: validationResult, diagnostic } of this._getDiagnosedResults(document, actionContext, 'NonconformingIri')) {
			const iri = validationResult.focusNode?.value;
			const expected = validationResult.expected;

			if (!iri || !expected || Uri.getNamespaceIri(iri) !== Uri.getNamespaceIri(expected)) {
				continue;
			}

			// The last character of the subject, since the rename provider renames the prefix of a
			// prefixed name when the position is on the prefix.
			const position = diagnostic.range.end.translate(0, -1);
			const displayIri = this._toDisplayIri(context.namespaces, expected);
			const commandArguments = [document.uri, position, iri, expected];

			result.push(
				this._createCommandAction(`Rename to ${displayIri}`, 'mentor.command.renameToConformingIri', commandArguments, diagnostic, true),
				this._createCommandAction(`Deprecate and replace with ${displayIri}`, 'mentor.command.deprecateAndReplaceIri', commandArguments, diagnostic, false, vscode.CodeActionKind.RefactorRewrite)
			);
		}

		return result;
	}

	/**
	 * Get quick fixes that write the value a value shape generates: "Add" for a property without a
	 * value, "Set … to" in place of the values of a property that does not conform.
	 * @param document An RDF document.
	 * @param actionContext The action context with the diagnostics at the range.
	 * @returns An array of code actions.
	 */
	private _provideGeneratedValueActions(document: vscode.TextDocument, actionContext: vscode.CodeActionContext): vscode.CodeAction[] {
		const result: vscode.CodeAction[] = [];

		for (const { context, result: validationResult, diagnostic } of this._getDiagnosedResults(document, actionContext)) {
			const isPending = validationResult.code === 'PendingValue';
			const shape = validationResult.valueShape;
			const focusNode = validationResult.focusNode;

			if ((!isPending && validationResult.code !== 'NonconformingValue') || !shape || !focusNode) {
				continue;
			}

			const value = this._iriResults?.generateValue(context, validationResult);

			if (!value) {
				continue;
			}

			const property = this._toDisplayIri(context.namespaces, shape.path);
			const valueText = TermSerializer.forSyntax(RdfSyntax.Turtle, { prefixes: context.namespaces }).serializeObject(value);
			const title = isPending ? `Add ${property} ${valueText}` : `Set ${property} to ${valueText}`;
			const commandArguments = [document.uri, focusNode.value, { predicate: shape.path, value }];

			result.push(this._createCommandAction(title, 'mentor.command.writeGeneratedValue', commandArguments, diagnostic, true));
		}

		return result;
	}

	/**
	 * Get the source action that adds the generated values of all properties without a value in
	 * a document, when it is asked for and value shapes apply to the document.
	 * @param document An RDF document.
	 * @param actionContext The action context, whose requested kinds include the source action.
	 * @returns The code action, or none.
	 */
	private _provideAddGeneratedValuesAction(document: vscode.TextDocument, actionContext: vscode.CodeActionContext): vscode.CodeAction[] {
		const kind = TurtleCodeActionsProvider.addGeneratedValuesKind;

		if (!actionContext.only?.contains(kind) || !this._iriResults) {
			return [];
		}

		const context = this._contextService.getDocumentContextFromUri(document.uri.toString());

		if (!context || !this._iriResults.hasValueShapes(context)) {
			return [];
		}

		const title = 'Add generated values in this file';

		return [{ kind, title, command: { title, command: 'mentor.command.addGeneratedValues', arguments: [document.uri] } }];
	}

	/**
	 * Get the quick fixes that fix all IRI and value results of the resources at the range, each
	 * with more than one, or else of the document, when it fixes more results than the quick fix of
	 * a single result. Fixing the whole document is also the `source.fixAll.mentor` source action.
	 * @param document An RDF document.
	 * @param actionContext The action context with the diagnostics at the range.
	 * @returns An array of code actions.
	 */
	private _provideFixAllActions(document: vscode.TextDocument, actionContext: vscode.CodeActionContext): vscode.CodeAction[] {
		const iriResults = this._iriResults;
		const diagnosed = iriResults ? this._getDiagnosedResults(document, actionContext).filter(({ result }) => iriResults.isFixable(result)) : [];

		if (!iriResults || diagnosed.length === 0) {
			return [];
		}

		const fixable = iriResults.getValidationResults(document.uri.toString()).filter(result => iriResults.isFixable(result));
		const countFixable = (subject: string) => fixable.filter(result => result.focusNode?.value === subject).length;
		const subjects = [...new Set(diagnosed.flatMap(({ result }) => result.focusNode ? [result.focusNode.value] : []))];
		const actions: vscode.CodeAction[] = [];

		for (const subject of subjects) {
			if (countFixable(subject) > 1) {
				const title = `Fix all IRI and value issues of ${this._toDisplayIri(diagnosed[0].context.namespaces, subject)}`;
				const diagnostics = diagnosed.filter(({ result }) => result.focusNode?.value === subject).map(({ diagnostic }) => diagnostic);

				actions.push({ kind: vscode.CodeActionKind.QuickFix, title, diagnostics, command: { title, command: 'mentor.command.fixAllIriIssues', arguments: [document.uri, subject] } });
			}
		}

		if (actions.length === 0 && fixable.length > Math.max(...subjects.map(countFixable))) {
			const title = 'Fix all IRI and value issues in this file';

			actions.push({ kind: vscode.CodeActionKind.QuickFix, title, diagnostics: diagnosed.map(({ diagnostic }) => diagnostic), command: { title, command: 'mentor.command.fixAllIriIssues', arguments: [document.uri] } });
		}

		return actions;
	}

	/**
	 * Get the source action that fixes all IRI and value results of a document, when it is asked
	 * for, such as on save, and the document has results to fix.
	 * @param document An RDF document.
	 * @param actionContext The action context, whose requested kinds include the source action.
	 * @returns The code action, or none.
	 */
	private _provideFixAllSourceAction(document: vscode.TextDocument, actionContext: vscode.CodeActionContext): vscode.CodeAction[] {
		const kind = TurtleCodeActionsProvider.fixAllKind;
		const iriResults = this._iriResults;

		if (!actionContext.only?.contains(kind) || !iriResults?.getValidationResults(document.uri.toString()).some(result => iriResults.isFixable(result))) {
			return [];
		}

		const title = 'Fix all IRI and value issues';

		return [{ kind, title, command: { title, command: 'mentor.command.fixAllIriIssues', arguments: [document.uri] } }];
	}

	/**
	 * Get quick fixes that write an entry into `.mentor/config.json` for an IRI result: suppress
	 * the result, or configure the validation of its shape, which offers the other entries in a
	 * quick pick.
	 * @param document An RDF document.
	 * @param actionContext The action context with the diagnostics at the range.
	 * @returns An array of code actions.
	 */
	private _provideConfigurationActions(document: vscode.TextDocument, actionContext: vscode.CodeActionContext): vscode.CodeAction[] {
		const result: vscode.CodeAction[] = [];

		for (const diagnosed of this._getDiagnosedResults(document, actionContext)) {
			const shape = this._iriResults?.getResultShape(diagnosed.result);

			if (shape) {
				result.push(...this._createConfigurationActions(diagnosed, shape));
			}
		}

		return result;
	}

	/**
	 * Create the quick fixes that write an entry into `.mentor/config.json` for one result:
	 * "Suppress this result", and "Configure validation of ‹shape›…" with the other entries.
	 * @param diagnosed The result, its diagnostic and the context of its document.
	 * @param resultShape The named shape of the result and its shapes graph.
	 */
	private _createConfigurationActions({ context, result, diagnostic }: DiagnosedResult, resultShape: ResultShape): vscode.CodeAction[] {
		const { shape } = resultShape;
		const shapeLabel = this._toDisplayIri(context.namespaces, shape);
		const actions: vscode.CodeAction[] = [];

		if (result.focusNode) {
			const entry = { focusNode: result.focusNode.value, shape, constraint: result.code };

			actions.push(this._createCommandAction('Suppress this result', 'mentor.command.addValidationConfigurationEntry', ['suppressions', entry], diagnostic, false));
		}

		const choices = this._getConfigurationChoices(context, result, resultShape, shapeLabel);

		actions.push(this._createCommandAction(`Configure validation of ${shapeLabel}…`, 'mentor.command.configureShapeValidation', [shapeLabel, choices], diagnostic, false));

		return actions;
	}

	/**
	 * Get the entries of `.mentor/config.json` that the configuration of a shape offers for one
	 * result: lower the severity of the shape, or exclude the shape or its shapes graph from the
	 * document's file or folder, or the shapes graph from the workspace.
	 * @param context The context of the document.
	 * @param result The result.
	 * @param resultShape The named shape of the result and its shapes graph.
	 * @param shapeLabel How the shape is shown.
	 * @returns The commands that write the entries, with their titles.
	 */
	private _getConfigurationChoices(context: IDocumentContext, result: IriValidationResult, resultShape: ResultShape, shapeLabel: string): vscode.Command[] {
		const { shape, shapesGraph } = resultShape;
		const shapesGraphPath = toWorkspacePath(shapesGraph);
		const documentReaches = getDocumentReaches(toWorkspacePath(context.graphIri));
		const exclude = (title: string, entry: object): vscode.Command => ({ title, command: 'mentor.command.addValidationConfigurationEntry', arguments: ['exclusions', entry] });
		const choices: vscode.Command[] = [];

		if (result.severity !== SH.Info) {
			choices.push({ title: `Lower the severity of ${shapeLabel}…`, command: 'mentor.command.lowerShapeSeverity', arguments: [shape, shapeLabel, result.severity] });
		}

		for (const reach of documentReaches) {
			choices.push(exclude(`Exclude ${shapeLabel} from ${reach.label}`, { shape, files: reach.files }));
		}

		if (shapesGraphPath) {
			for (const reach of [...documentReaches, { label: 'the workspace', files: ['**'] }]) {
				choices.push(exclude(`Exclude ${shapesGraphPath} from ${reach.label}`, { shapes: [shapesGraphPath], files: reach.files }));
			}
		}

		return choices;
	}

	/**
	 * Create a quick fix that runs a command.
	 * @param title The title of the quick fix and its command.
	 * @param command The ID of the command.
	 * @param commandArguments The arguments of the command.
	 * @param diagnostic The diagnostic the quick fix resolves.
	 * @param isPreferred Whether the quick fix is the preferred one for the diagnostic.
	 * @param kind The kind of the code action; a quick fix by default.
	 * @returns The code action.
	 */
	private _createCommandAction(title: string, command: string, commandArguments: unknown[], diagnostic: vscode.Diagnostic, isPreferred: boolean, kind: vscode.CodeActionKind = vscode.CodeActionKind.QuickFix): vscode.CodeAction {
		return {
			kind,
			title,
			diagnostics: [diagnostic],
			isPreferred,
			command: { title, command, arguments: commandArguments },
		};
	}

	/**
	 * Shows an IRI as a prefixed name where the document declares a prefix for its namespace.
	 * @param prefixes The prefixes the document declares.
	 * @param iri The IRI.
	 */
	private _toDisplayIri(prefixes: Record<string, string>, iri: string): string {
		const namespace = Uri.getNamespaceIri(iri);
		const prefix = Object.keys(prefixes).find(p => prefixes[p] === namespace);

		return prefix !== undefined ? `${prefix}:${iri.substring(namespace.length)}` : `<${iri}>`;
	}

	/**
	 * Get code actions for single-use blank nodes that can be inlined.
	 *
	 * When any single-use blank nodes exist in the document, a Refactor action is offered.
	 * @param document An RDF document.
	 * @returns An array of code actions.
	 */
	private _provideInlineBlankNodesActions(document: vscode.TextDocument): vscode.CodeAction[] {
		const allDiagnostics = vscode.languages.getDiagnostics(document.uri)
			.filter(d => d.code === INLINE_SINGLE_USE_BLANK_NODE_CODE);

		if (allDiagnostics.length === 0) {
			return [];
		}

		const result: vscode.CodeAction[] = [];

		// Refactor action always shown when single-use blank nodes exist.
		result.push({
			kind: vscode.CodeActionKind.Refactor,
			title: `Inline single-use blank nodes (${allDiagnostics.length})`,
			command: {
				title: 'Inline Blank Nodes',
				command: 'mentor.command.inlineBlankNodes',
				arguments: [document.uri],
			},
		});

		return result;
	}

	/**
	 * Get code actions that provide refactoring actions for the given document.
	 * @param document An RDF document context.
	 * @param range The range of the current edit.
	 * @param actionContext The action context.
	 * @returns An array of code actions.
	 */
	private _provideRefactoringActions(document: vscode.TextDocument, range: vscode.Range, actionContext: vscode.CodeActionContext): vscode.CodeAction[] {
		const context = this._contextService.getDocumentContext(document, TurtleDocument);

		if (!context) {
			return [];
		}

		const result: vscode.CodeAction[] = [];

		// Selection-based refactorings (range may span multiple lines).
		const inlinePrefixesAction = this._createInlineSelectedPrefixesAction(document, context, range);

		if (inlinePrefixesAction) {
			result.push(inlinePrefixesAction);
		}

		// Token-based refactorings for the current position.
		const token = getTokenAtPosition(context.tokens, range.start);

		if (!token) {
			return result;
		}

		const defaultPrefixAction = this._createMakeDefaultPrefixAction(document, context, token, range.start);

		if (defaultPrefixAction) {
			result.push(defaultPrefixAction);
		}

		switch (token.tokenType.name) {
			case RdfToken.IRIREF.name: {
				const namespaceIri = Uri.getNamespaceIri(getIriFromIriReference(token.image));

				result.push({
					kind: vscode.CodeActionKind.Refactor,
					title: 'Define prefix for IRI',
					isPreferred: true,
					command: {
						title: 'Define prefix for IRI',
						command: 'mentor.command.implementPrefixForIri',
						arguments: [document.uri, namespaceIri, token]
					}
				});

				break;
			}
			case RdfToken.PNAME_NS.name:
			case RdfToken.PREFIX.name:
			case RdfToken.TTL_PREFIX.name: {
				result.push({
					kind: vscode.CodeActionKind.Refactor,
					title: 'Sort prefixes',
					isPreferred: true,
					command: {
						title: 'Sort prefixes',
						command: 'mentor.command.sortPrefixes',
						arguments: [document.uri, token]
					}
				});

				// Add conversion actions for prefix definitions.
				if (token.tokenType.name === RdfToken.PREFIX.name) {
					result.push(this._createConvertPrefixAction(document, context, token, 'turtle'));
				} else if (token.tokenType.name === RdfToken.TTL_PREFIX.name) {
					result.push(this._createConvertPrefixAction(document, context, token, 'sparql'));
				}

				break;
			}
		}

		return result;
	}

	/**
	 * Creates a refactor code action that renames the prefix at a position to the empty prefix
	 * (`:`), when the prefix is declared and the empty prefix is not.
	 * @param document The text document.
	 * @param context The Turtle document context.
	 * @param token The token at the position.
	 * @param position The position of the cursor.
	 * @returns The code action, or `undefined` when the prefix cannot become the empty prefix.
	 */
	private _createMakeDefaultPrefixAction(document: vscode.TextDocument, context: TurtleDocument, token: IToken, position: vscode.Position): vscode.CodeAction | undefined {
		const prefixToken = this._getPrefixTokenAt(context, token, position);

		if (!prefixToken) {
			return undefined;
		}

		const prefix = prefixToken.image.substring(0, prefixToken.image.indexOf(':'));

		if (prefix === '' || context.namespaces[prefix] === undefined || context.namespaces[''] !== undefined) {
			return undefined;
		}

		const title = `Make ${prefix}: the default prefix (:)`;
		const { start } = getTokenPosition(prefixToken);

		return {
			kind: vscode.CodeActionKind.RefactorRewrite,
			title,
			command: { title, command: 'mentor.command.makeDefaultPrefix', arguments: [document.uri, new vscode.Position(start.line, start.character)] }
		};
	}

	/**
	 * Gets the token whose prefix the cursor is on: the prefix of a declaration when the cursor is
	 * on its keyword, or a prefixed name when the cursor is on its prefix.
	 * @param context The Turtle document context.
	 * @param token The token at the position.
	 * @param position The position of the cursor.
	 * @returns The token, or `undefined` when the cursor is not on a prefix.
	 */
	private _getPrefixTokenAt(context: TurtleDocument, token: IToken, position: vscode.Position): IToken | undefined {
		switch (token.tokenType.name) {
			case RdfToken.PREFIX.name:
			case RdfToken.TTL_PREFIX.name: {
				const prefixToken = context.tokens[context.tokens.indexOf(token) + 1];

				return prefixToken?.tokenType.name === RdfToken.PNAME_NS.name ? prefixToken : undefined;
			}
			case RdfToken.PNAME_NS.name:
			case RdfToken.PNAME_LN.name: {
				return isPrefixTokenAtPosition(token, position) ? token : undefined;
			}
			default: {
				return undefined;
			}
		}
	}

	/**
	 * Creates a refactor code action that removes prefix definitions within the selected range
	 * and rewrites all PNAME occurrences of those prefixes into IRIREFs.
	 */
	private _createInlineSelectedPrefixesAction(document: vscode.TextDocument, context: TurtleDocument, selection: vscode.Range): vscode.CodeAction | undefined {
		const startLine = Math.min(selection.start.line, selection.end.line);
		const endLine = Math.max(selection.start.line, selection.end.line);

		// Find all prefix declaration tokens in the selected line range.
		const selectedPrefixDecls = context.tokens.filter(t => {
			const type = t.tokenType.name;

			if (type !== RdfToken.PREFIX.name && type !== RdfToken.TTL_PREFIX.name) {
				return false;
			}

			const line = (t.startLine ?? 1) - 1;
			return line >= startLine && line <= endLine;
		});

		if (selectedPrefixDecls.length === 0) {
			return;
		}

		const prefixToIri = new Map<string, string>();
		const prefixDeclLines = new Set<number>();

		for (const decl of selectedPrefixDecls) {
			const def = getNamespaceDefinition(context.tokens, decl);
			if (!def) continue;
			prefixToIri.set(def.prefix, def.uri);
			prefixDeclLines.add((decl.startLine ?? 1) - 1);
		}

		if (prefixToIri.size === 0) {
			return;
		}

		const prefixList = Array.from(prefixToIri.keys()).sort();
		const title = prefixList.length === 1
			? `Inline prefix: ${prefixList[0]}`
			: `Inline selected prefixes (${prefixList.length})`;

		const action: vscode.CodeAction = {
			kind: vscode.CodeActionKind.Refactor,
			title,
			isPreferred: false,
		};

		const edit = new vscode.WorkspaceEdit();
		const prefixMap = Object.fromEntries(prefixToIri);

		// 1) Remove the selected prefix definition lines.
		for (const line of prefixDeclLines) {
			if (line < 0 || line >= document.lineCount) continue;
			edit.delete(document.uri, document.lineAt(line).rangeIncludingLineBreak);
		}

		// 2) Replace all occurrences of pnames using those prefixes with IRIREFs.
		for (const t of context.tokens) {
			const type = t.tokenType.name;
			if (type !== RdfToken.PNAME_NS.name && type !== RdfToken.PNAME_LN.name) {
				continue;
			}

			const tokenLine = (t.startLine ?? 1) - 1;
			if (prefixDeclLines.has(tokenLine)) {
				continue;
			}

			const prefix = t.image.split(':')[0];
			if (!prefixToIri.has(prefix)) {
				continue;
			}

			const expandedIri = getIriFromPrefixedName(prefixMap, t.image);
			if (!expandedIri) {
				continue;
			}

			const { start, end } = getTokenPosition(t);
			const tokenRange = new vscode.Range(
				new vscode.Position(start.line, start.character),
				new vscode.Position(end.line, end.character)
			);

			edit.replace(document.uri, tokenRange, `<${expandedIri}>`);
		}

		if (edit.size > 0) {
			action.edit = edit;
			return action;
		}
	}

	/**
	 * Create a code action for converting all prefix definitions between Turtle and SPARQL styles.
	 * @param document The text document.
	 * @param context The Turtle document context.
	 * @param token The prefix token (PREFIX or TTL_PREFIX).
	 * @param targetStyle The target style to convert to ('turtle' for @prefix, 'sparql' for PREFIX).
	 * @returns A code action for converting all prefix definitions.
	 */
	private _createConvertPrefixAction(document: vscode.TextDocument, context: TurtleDocument, token: IToken, targetStyle: 'turtle' | 'sparql'): vscode.CodeAction {
		const title = targetStyle === 'turtle' ? 'Convert all to @prefix' : 'Convert all to PREFIX';

		const action: vscode.CodeAction = {
			kind: vscode.CodeActionKind.Refactor,
			title,
			isPreferred: false,
		};

		const edit = new vscode.WorkspaceEdit();

		// Iterate over all tokens and convert all prefix definitions to the target style.
		for (const t of context.tokens) {
			if (t.tokenType.name === RdfToken.PREFIX.name || t.tokenType.name === RdfToken.TTL_PREFIX.name) {
				const ns = getNamespaceDefinition(context.tokens, t);

				if (ns) {
					const line = (t.startLine ?? 1) - 1;
					const lineRange = document.lineAt(line).range;

					const newDefinition = targetStyle === 'turtle'
						? `@prefix ${ns.prefix}: <${ns.uri}> .`
						: `PREFIX ${ns.prefix}: <${ns.uri}>`;

					edit.replace(document.uri, lineRange, newDefinition);
				}
			}
		}

		if (edit.size > 0) {
			action.edit = edit;
		}

		return action;
	}

	/**
	 * Get a code action for defining missing prefixes.
	 * @param document An RDF document context.
	 * @param prefixes The prefixes to define.
	 * @returns Code actions for defining missing prefixes.
	 */
	private _provideFixMissingPrefixesActions(document: vscode.TextDocument, actionContext: vscode.CodeActionContext): vscode.CodeAction[] {
		const result: vscode.CodeAction[] = [];

		const documentDiagnostics = vscode.languages.getDiagnostics(document.uri);

		// 1. Find all unused prefixes in the whole document, and add them as a repair option on top.
		const undefinedPrefixes = getPrefixesWithErrorCode(document, documentDiagnostics, 'UndefinedNamespacePrefixError');

		if (undefinedPrefixes.length > 0) {
			// Fixing missing prefixes is implemented as a command instead of a static edit because 
			// the document may change in the meantime and the insert range may no longer be valid.
			result.push({
				kind: vscode.CodeActionKind.QuickFix,
				title: 'Implement missing prefixes',
				isPreferred: true,
				command: {
					title: 'Implement missing prefixes',
					command: 'mentor.command.implementPrefixes',
					arguments: [document.uri, Array.from(undefinedPrefixes)]
				}
			});
		}

		// Note, the unused prefix diagnostics contain the _whole_ line of the prefix definition, so we need to extract the prefix from it.
		const unusedPrefixes = getPrefixesWithErrorCode(document, documentDiagnostics, 'UnusedNamespacePrefixHint');

		if (unusedPrefixes.length > 0) {
			result.push({
				kind: vscode.CodeActionKind.QuickFix,
				title: 'Remove unused prefixes',
				isPreferred: true,
				command: {
					title: 'Remove unused prefixes',
					command: 'mentor.command.deletePrefixes',
					arguments: [document.uri, unusedPrefixes]
				}
			});
		}

		// 2. Find all unused prefixes in the context and add them as the second repair option.
		for (let prefix of getPrefixesWithErrorCode(document, actionContext.diagnostics, 'UndefinedNamespacePrefixError')) {
			result.push({
				kind: vscode.CodeActionKind.QuickFix,
				title: `Implement missing prefix: ${prefix}`,
				isPreferred: false,
				command: {
					title: `Implement missing prefix: ${prefix}`,
					command: 'mentor.command.implementPrefixes',
					arguments: [document.uri, [prefix]]
				}
			});
		}

		for (let prefix of getPrefixesWithErrorCode(document, actionContext.diagnostics, 'UnusedNamespacePrefixHint')) {
			result.push({
				kind: vscode.CodeActionKind.QuickFix,
				title: `Remove unused prefix: ${prefix}`,
				isPreferred: false,
				command: {
					title: `Remove unused prefix: ${prefix}`,
					command: 'mentor.command.deletePrefixes',
					arguments: [document.uri, [prefix]]
				}
			});
		}

		return result;
	}

}
/**
 * Gives the path of a workspace graph relative to the workspace root, without the slug of a
 * notebook cell.
 * @param graphIri The graph IRI.
 * @returns The path; none for a graph outside the workspace.
 */
function toWorkspacePath(graphIri: vscode.Uri | string): string | undefined {
	const uri = typeof graphIri === 'string' ? vscode.Uri.parse(graphIri) : graphIri;

	return uri.scheme === WorkspaceUri.uriScheme ? WorkspaceUri.toWorkspaceUri(uri)?.relativePath : undefined;
}

/**
 * Gives the files a quick fix can exclude from: the document's file, and its folder unless the
 * file is at the workspace root.
 * @param documentPath The path of the document relative to the workspace root.
 */
function getDocumentReaches(documentPath: string | undefined): ExclusionReach[] {
	if (!documentPath) {
		return [];
	}

	const folder = documentPath.substring(0, documentPath.lastIndexOf('/'));
	const reaches = [{ label: 'this file', files: [documentPath] }];

	if (folder) {
		reaches.push({ label: 'this folder', files: [`${folder}/**`] });
	}

	return reaches;
}
