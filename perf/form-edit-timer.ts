import * as vscode from 'vscode';
import { container } from 'tsyringe';
import { Literal, NamedNode } from '@rdfjs/types';
import { QuadContext } from '@faubulous/mentor-rdf-parsers';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { EditVerifier } from '@src/services/editing/edit-verifier';
import { ServiceToken } from '@src/services/tokens';
import { applyWorkspaceEditTo, createEditableTextDocument } from '@src/utilities/mocks/factories';
import { registerResourceCardService } from '@src/utilities/mocks/resource-card-fixtures';
import { __events, createMockWebviewPanel } from '@src/utilities/mocks/vscode';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { EditorSnapshotService } from '@src/views/webviews/services/editing/editor-snapshot-service';
import { FormEditorSession } from '@src/views/webviews/views/form-editor/form-editor-session';
import { MemoryUsageTester } from './memory-usage-tester';

/**
 * How long the token source waits after a change before it parses the document again, and a
 * little more, so that the parse it schedules has run.
 */
const DEBOUNCED_PARSE_WAIT = 400;

/**
 * The methods that carry the work of an edit, timed whoever calls them, by the name of their phase.
 */
const TIMED_METHODS: { owner: object; method: string; phase: string }[] = [
	{ owner: EditVerifier.prototype, method: 'verify', phase: 'verify the edit' },
	{ owner: TurtleDocument.prototype, method: 'parse', phase: 'parse the text' },
	{ owner: TurtleDocument.prototype, method: 'adoptTokens', phase: 'adopt the verified tokens' },
	{ owner: TurtleDocument.prototype, method: 'getQuadContexts', phase: 'read the quad contexts' },
	{ owner: TurtleDocument.prototype, method: 'loadTriples', phase: 'load the triples' },
	{ owner: TurtleDocument.prototype, method: 'infer', phase: 'infer' },
	{ owner: EditorSnapshotService.prototype, method: 'build', phase: 'build the snapshot' }
];

/**
 * The time spent in one phase and how often it ran.
 */
interface PhaseTotal {
	/**
	 * The time spent in the phase.
	 */
	milliseconds: number;

	/**
	 * How often the phase ran.
	 */
	calls: number;
}

/**
 * The timing of the edits of one document.
 */
export interface FormEditTiming {
	/**
	 * The name of the document.
	 */
	name: string;

	/**
	 * The length of its text.
	 */
	length: number;

	/**
	 * For each edit, the time from the request until the host confirmed it.
	 */
	confirmMilliseconds: number[];

	/**
	 * The time spent in each phase over all edits, until the document was idle again.
	 */
	phases: Map<string, PhaseTotal>;
}

/**
 * Times the edits of the form editor end to end, through its session and the document pipeline of
 * Mentor: the time until the host confirms an edit, and the work in each phase from the request
 * until the document is idle again, the debounced parse of the changed text included. The edits
 * give single literal values a new text, as editing a label in the form does.
 */
export class FormEditTimer {
	private readonly _phases = new Map<string, PhaseTotal>();

	private _restoreMethods: (() => void)[] = [];

	/**
	 * Create a timer.
	 * @param _editCount The number of edits made in each document.
	 */
	constructor(private readonly _editCount: number) { }

	/**
	 * Open a document in a form editor session and time edits to it.
	 * @param name The name of the document.
	 * @param text The Turtle text of the document.
	 * @returns The timing of its edits.
	 */
	async measure(name: string, text: string): Promise<FormEditTiming> {
		// The services of a document measured before would react to the changes of this one.
		__events.reset();

		const uri = `file:///perf/${name}`;
		const document = createEditableTextDocument(text, { uri });
		const pipeline = new MemoryUsageTester().createPipeline();
		const confirmations = new Map<string, number>();

		container.registerInstance(ServiceToken.DocumentContextService, pipeline.contextService);
		container.registerInstance(ServiceToken.DocumentTokenSource, pipeline.tokenSource);
		container.registerInstance(ServiceToken.VocabularyRepository, pipeline.vocabulary);
		registerResourceCardService();

		// The open documents of the mock workspace are a plain list the harness adds to.
		const openDocuments = vscode.workspace.textDocuments as vscode.TextDocument[];

		openDocuments.push(document);
		vscode.workspace.applyEdit = async edit => {
			applyWorkspaceEditTo(edit, document);
			__events.fireDidChangeTextDocument({ document, contentChanges: [], reason: undefined });

			return true;
		};

		const panel = createMockWebviewPanel();

		panel.webview.postMessage = async (message: { id: string; editId?: string }) => {
			if (message.id === 'EditApplied' && message.editId) {
				confirmations.set(message.editId, performance.now());
			}

			return true;
		};

		const extensionContext = { subscriptions: [], extensionUri: vscode.Uri.parse('file:///extension') } as unknown as vscode.ExtensionContext;
		const session = new FormEditorSession(extensionContext, document, panel as unknown as vscode.WebviewPanel);

		await session.initialize();
		panel.webview.__receive({ id: 'Ready' });
		await this._waitUntilIdle(pipeline.contextService, uri);

		const context = pipeline.contextService.contexts[uri] as TurtleDocument;
		const targets = this._pickTargets(context.getQuadContexts());
		const confirmMilliseconds: number[] = [];

		this._timeMethods();

		try {
			for (const [index, target] of targets.entries()) {
				const editId = `edit-${index}`;
				const start = performance.now();

				await session.applyEdit(editId, document.version, [{ op: 'setValues', subject: target.subject as NamedNode, predicate: target.predicate.value, values: [{ kind: 'term', term: this._editedValue(target.object as Literal, index) }] }]);
				confirmMilliseconds.push((confirmations.get(editId) ?? Number.NaN) - start);
				await this._waitUntilIdle(pipeline.contextService, uri);
			}
		} finally {
			this._restoreMethods.forEach(restore => restore());
			this._restoreMethods = [];
			session.dispose();
			openDocuments.splice(openDocuments.indexOf(document), 1);
		}

		return { name, length: text.length, confirmMilliseconds, phases: new Map(this._phases) };
	}

	/**
	 * Print the timing of a document: the median time until an edit is confirmed, and the time
	 * and the calls of each phase per edit.
	 * @param timing The timing.
	 */
	printResults(timing: FormEditTiming): void {
		const edits = timing.confirmMilliseconds.length;
		const sorted = [...timing.confirmMilliseconds].sort((a, b) => a - b);

		process.stdout.write(`\n${timing.name} (${(timing.length / 1e6).toFixed(2)} MB, ${edits} edits)\n`);
		process.stdout.write(`  ${'until confirmed (median)'.padEnd(28)} ${sorted[Math.floor(edits / 2)].toFixed(1).padStart(8)} ms\n`);

		for (const [phase, total] of timing.phases) {
			process.stdout.write(`  ${phase.padEnd(28)} ${(total.milliseconds / edits).toFixed(1).padStart(8)} ms  ${(total.calls / edits).toFixed(1)} calls per edit\n`);
		}
	}

	/**
	 * Pick the statements to edit: single literal values of named resources, spread over the
	 * document.
	 * @param quadContexts The statements of the document.
	 * @returns The statements.
	 */
	private _pickTargets(quadContexts: readonly QuadContext[]): QuadContext[] {
		const valueCounts = new Map<string, number>();
		const keyOf = (quad: QuadContext): string => `${quad.subject.value} ${quad.predicate.value}`;

		for (const quad of quadContexts) {
			valueCounts.set(keyOf(quad), (valueCounts.get(keyOf(quad)) ?? 0) + 1);
		}

		const candidates = quadContexts.filter(quad => quad.subject.termType === 'NamedNode' && quad.object.termType === 'Literal' && valueCounts.get(keyOf(quad)) === 1);
		const step = Math.max(1, Math.floor(candidates.length / this._editCount));

		return Array.from({ length: Math.min(this._editCount, candidates.length) }, (_, index) => candidates[index * step]);
	}

	/**
	 * The new value of an edited literal: its text with a mark of the edit, in its language or
	 * datatype.
	 * @param value The value.
	 * @param index The number of the edit.
	 * @returns The new value.
	 */
	private _editedValue(value: Literal, index: number): Literal {
		return RdfDataFactory.literal(`${value.value} (edit ${index})`, value.language || value.datatype);
	}

	/**
	 * Wrap the methods that carry the work of an edit, adding their time to their phase.
	 */
	private _timeMethods(): void {
		this._phases.clear();

		for (const { owner, method, phase } of TIMED_METHODS) {
			const target = owner as Record<string, unknown>;
			const original = target[method];

			if (typeof original !== 'function') {
				continue;
			}

			const total: PhaseTotal = { milliseconds: 0, calls: 0 };

			this._phases.set(phase, total);
			target[method] = function (this: unknown, ...args: unknown[]): unknown {
				const start = performance.now();
				const result = original.apply(this, args);
				const add = (): void => {
					total.milliseconds += performance.now() - start;
					total.calls++;
				};

				if (result instanceof Promise) {
					return result.finally(add);
				}

				add();

				return result;
			};

			this._restoreMethods.push(() => {
				target[method] = original;
			});
		}
	}

	/**
	 * Wait until the debounced parse of the last change has run and the document is loaded again.
	 * @param contextService The document context service.
	 * @param uri The URI of the document.
	 */
	private async _waitUntilIdle(contextService: { isLoading(uri: string): boolean; waitUntilLoaded(uri: string): Promise<void> }, uri: string): Promise<void> {
		await new Promise(resolve => setTimeout(resolve, DEBOUNCED_PARSE_WAIT));

		while (contextService.isLoading(uri)) {
			await contextService.waitUntilLoaded(uri);
		}

		await new Promise(resolve => setTimeout(resolve, 0));
	}
}
