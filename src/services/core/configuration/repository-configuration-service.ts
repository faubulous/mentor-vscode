import * as vscode from 'vscode';
import { WorkspaceUri } from '@src/providers/workspace-uri';
import { ConfigurationProblem } from './configuration-problem';
import { EMPTY_REPOSITORY_CONFIGURATION, RepositoryConfiguration } from './repository-configuration';
import { RepositoryConfigurationParser } from './repository-configuration-parser';

/**
 * The path of the configuration file, relative to the workspace root.
 */
export const REPOSITORY_CONFIGURATION_PATH = '.mentor/config.json';

/**
 * The code of a problem in the configuration file.
 */
export const INVALID_CONFIGURATION_CODE = 'InvalidConfiguration';

/**
 * Reads the repository's configuration from `.mentor/config.json` at the workspace root and keeps
 * it current.
 *
 * - Without the file, the configuration is empty: every shapes graph applies everywhere.
 * - While the file as a whole is invalid, the last valid configuration is kept, so a keystroke
 *   that breaks the JSON does not change any results. Without a valid configuration since
 *   startup, there is none, and nothing is validated.
 * - A single invalid entry is reported as `InvalidConfiguration` in the file and left out; the
 *   rest applies. JSON syntax errors are left to VS Code's JSON support, which reports them.
 */
export class RepositoryConfigurationService implements vscode.Disposable {
	private readonly _parser = new RepositoryConfigurationParser();

	private readonly _diagnostics = vscode.languages.createDiagnosticCollection('mentor-configuration');

	private readonly _onDidChange = new vscode.EventEmitter<void>();

	private readonly _disposables: vscode.Disposable[] = [this._diagnostics, this._onDidChange];

	private _configuration: RepositoryConfiguration | undefined;

	private _isFileValid = true;

	/**
	 * Fires when the configuration in effect changes.
	 */
	readonly onDidChange = this._onDidChange.event;

	/**
	 * The configuration in effect: the last valid one; `undefined` before the file is read and
	 * while it has been invalid since startup.
	 */
	get configuration(): RepositoryConfiguration | undefined {
		return this._configuration;
	}

	/**
	 * Whether the configuration file, as it is now, is valid as a whole.
	 */
	get isFileValid(): boolean {
		return this._isFileValid;
	}

	/**
	 * The URI of the configuration file; `undefined` without a workspace root.
	 */
	get configurationUri(): vscode.Uri | undefined {
		const root = WorkspaceUri.getEffectiveRootUri();

		return root ? vscode.Uri.joinPath(root, REPOSITORY_CONFIGURATION_PATH) : undefined;
	}

	/**
	 * Reads the configuration file and watches it for changes. Called once the workspace root is
	 * known, before the workspace is indexed.
	 */
	async initialize(): Promise<void> {
		const root = WorkspaceUri.getEffectiveRootUri();

		if (!root) {
			return;
		}

		const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(root, REPOSITORY_CONFIGURATION_PATH));
		const reload = () => { void this.reload(); };

		this._disposables.push(watcher, watcher.onDidCreate(reload), watcher.onDidChange(reload), watcher.onDidDelete(reload));

		await this.reload();
	}

	/**
	 * Reads the configuration file again and fires {@link onDidChange} when the configuration in
	 * effect changed.
	 */
	async reload(): Promise<void> {
		const uri = this.configurationUri;
		const text = uri ? await this._readText(uri) : undefined;
		const previous = this._configuration;

		if (text === undefined) {
			this._configuration = EMPTY_REPOSITORY_CONFIGURATION;
			this._isFileValid = true;
			this._diagnostics.clear();
		} else {
			const result = this._parser.parse(text);

			// An invalid file keeps the configuration in effect, if there is one.
			this._configuration = result.configuration ?? this._configuration;
			this._isFileValid = result.configuration !== undefined;
			this._publishProblems(uri!, text, result.problems);
		}

		if (JSON.stringify(previous) !== JSON.stringify(this._configuration)) {
			this._onDidChange.fire();
		}
	}

	/**
	 * Reads the text of the configuration file.
	 * @param uri The file URI.
	 * @returns The text; `undefined` when the file does not exist.
	 */
	private async _readText(uri: vscode.Uri): Promise<string | undefined> {
		try {
			return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
		} catch {
			return undefined;
		}
	}

	/**
	 * Shows the problems of the file, apart from JSON syntax errors, as diagnostics.
	 * @param uri The file URI.
	 * @param text The file text.
	 * @param problems The problems.
	 */
	private _publishProblems(uri: vscode.Uri, text: string, problems: readonly ConfigurationProblem[]): void {
		const diagnostics = problems.filter(problem => problem.kind !== 'syntax').map(problem => {
			const diagnostic = new vscode.Diagnostic(this._toRange(text, problem.offset, problem.length), problem.message, vscode.DiagnosticSeverity.Error);

			diagnostic.code = INVALID_CONFIGURATION_CODE;
			diagnostic.source = 'Mentor';

			return diagnostic;
		});

		this._diagnostics.set(uri, diagnostics);
	}

	/**
	 * Converts an offset and length in a text to a range.
	 * @param text The text.
	 * @param offset The offset.
	 * @param length The length.
	 */
	private _toRange(text: string, offset: number, length: number): vscode.Range {
		return new vscode.Range(this._toPosition(text, offset), this._toPosition(text, offset + length));
	}

	/**
	 * Converts an offset in a text to a position.
	 * @param text The text.
	 * @param offset The offset.
	 */
	private _toPosition(text: string, offset: number): vscode.Position {
		const before = text.slice(0, offset);
		const line = before.split('\n').length - 1;

		return new vscode.Position(line, offset - (before.lastIndexOf('\n') + 1));
	}

	dispose(): void {
		for (const disposable of this._disposables) {
			disposable.dispose();
		}
	}
}
