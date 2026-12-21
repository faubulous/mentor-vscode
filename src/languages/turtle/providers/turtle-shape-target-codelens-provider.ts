import * as vscode from 'vscode';
import { IDocumentContextService } from '@src/services/document';
import { DocumentShape } from '@src/services/validation/document-shape';
import { ShapeTargetService } from '@src/services/validation/shape-target-service';
import { ShowShapeTargetsArguments } from '@src/commands/validation/show-shape-targets-arguments';
import { ShapeTargetTreeInput } from '@src/views/references/shape-target-tree-input';
import { getConfig } from '@src/utilities/vscode/config';
import { Debouncer } from '@src/utilities/debounce';

/**
 * A shape lens that is not resolved yet: the shape and the shape graph it belongs to.
 */
interface UnresolvedShapeLens {
	/**
	 * The shape document.
	 */
	documentUri: vscode.Uri;

	/**
	 * The shape graph that the authoring profiles include.
	 */
	shapeGraphUri: string;

	/**
	 * The shape.
	 */
	shape: DocumentShape;
}

/**
 * Shows above each node shape and property shape of a shape document how many focus
 * nodes it validates in the documents of the authoring profiles that include the shape
 * document. A shape document that no profile includes gets a single "Unused" lens.
 */
export class TurtleShapeTargetCodeLensProvider implements vscode.CodeLensProvider {
	private _enabled: boolean = getConfig().get('editor.codeLensEnabled', true);

	/**
	 * The shapes of the lenses that are not resolved yet. Counting the focus nodes of a
	 * shape resolves its targets in every profile document, so it is deferred to
	 * {@link resolveCodeLens}, which VS Code only calls for the visible lenses.
	 */
	private readonly _unresolvedLenses = new WeakMap<vscode.CodeLens, UnresolvedShapeLens>();

	/**
	 * Coalesces refresh fires: the targets change with every indexed document.
	 */
	private readonly _refreshDebouncer = new Debouncer(250);

	private readonly _onDidChangeCodeLenses = new vscode.EventEmitter<void>();

	onDidChangeCodeLenses: vscode.Event<void> = this._onDidChangeCodeLenses.event;

	constructor(
		private readonly _contextService: IDocumentContextService,
		private readonly _shapeTargetService: ShapeTargetService
	) {
		vscode.workspace.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration('mentor.editor.codeLensEnabled')) {
				this._enabled = getConfig().get('editor.codeLensEnabled', true);
				this._onDidChangeCodeLenses.fire();
			}
		});

		this._shapeTargetService.onDidChangeTargets(() => {
			if (!this._enabled) {
				return;
			}

			// Checked once per burst: finding the shapes of the visible documents reads the store.
			this._refreshDebouncer.schedule(() => {
				if (this._isShapeDocumentVisible()) {
					this._onDidChangeCodeLenses.fire();
				}
			});
		});
	}

	/**
	 * Creates the unresolved lenses of the shapes of a document, or the Unused lens of a
	 * shape document that no profile includes.
	 * @param document The document.
	 * @returns The lenses, resolved later by {@link resolveCodeLens}.
	 */
	provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
		// Notebook cells carry their slug lens on the first line and are no shape files.
		if (!this._enabled || document.uri.scheme === 'vscode-notebook-cell') {
			return [];
		}

		const context = this._contextService.contexts[document.uri.toString()];

		if (!context) {
			return [];
		}

		const shapes = this._shapeTargetService.getShapes(context);

		if (shapes.length === 0) {
			return [];
		}

		const shapeGraphUri = this._shapeTargetService.getProfileShapeGraphs(context)[0];

		if (!shapeGraphUri) {
			return [this._createUnusedLens()];
		}

		return shapes.map(shape => this._createShapeLens(document.uri, shapeGraphUri, shape));
	}

	/**
	 * Fills in the number of focus nodes of a shape lens.
	 * @param codeLens A lens returned by {@link provideCodeLenses}.
	 * @returns The lens with its command.
	 */
	async resolveCodeLens(codeLens: vscode.CodeLens): Promise<vscode.CodeLens> {
		const lens = this._unresolvedLenses.get(codeLens);

		if (!lens) {
			return codeLens;
		}

		const files = await this._shapeTargetService.getTargetFiles(lens.shapeGraphUri, lens.shape.term);

		if (files.length === 0) {
			codeLens.command = { title: 'No targets', command: '' };

			return codeLens;
		}

		const verb = lens.shape.isPropertyShape ? 'Checks' : 'Targets';
		const args: ShowShapeTargetsArguments = {
			shapeGraphUri: lens.shapeGraphUri,
			termType: lens.shape.term.termType === 'BlankNode' ? 'BlankNode' : 'NamedNode',
			value: lens.shape.term.value,
			label: lens.shape.label,
			documentUri: lens.documentUri.toString(),
			line: codeLens.range.start.line,
			character: codeLens.range.start.character,
		};

		codeLens.command = {
			title: `${verb} ${ShapeTargetTreeInput.describeCount(files)}`,
			tooltip: 'Show the resources this shape validates',
			command: 'mentor.command.showShapeTargets',
			arguments: [args],
		};

		return codeLens;
	}

	/**
	 * Creates the unresolved lens of a shape at its first subject position.
	 * @param documentUri The shape document.
	 * @param shapeGraphUri The shape graph the profiles include.
	 * @param shape The shape.
	 */
	private _createShapeLens(documentUri: vscode.Uri, shapeGraphUri: string, shape: DocumentShape): vscode.CodeLens {
		const range = shape.ranges[0];
		const codeLens = new vscode.CodeLens(new vscode.Range(range.start.line, range.start.character, range.end.line, range.end.character));

		this._unresolvedLenses.set(codeLens, { documentUri, shapeGraphUri, shape });

		return codeLens;
	}

	/**
	 * Creates the lens of a shape document that no authoring profile includes; it opens
	 * the profile settings.
	 */
	private _createUnusedLens(): vscode.CodeLens {
		return new vscode.CodeLens(new vscode.Range(0, 0, 0, 0), {
			title: 'Unused',
			tooltip: 'No authoring profile includes this shape file. Click to manage the authoring profiles.',
			command: 'mentor.command.openSettings',
			arguments: ['authoring.profiles'],
		});
	}

	/**
	 * Whether a visible editor shows a document with shapes, whose lenses would change.
	 */
	private _isShapeDocumentVisible(): boolean {
		return vscode.window.visibleTextEditors.some(editor => {
			const context = this._contextService.contexts[editor.document.uri.toString()];

			return context !== undefined && this._shapeTargetService.getShapes(context).length > 0;
		});
	}
}
