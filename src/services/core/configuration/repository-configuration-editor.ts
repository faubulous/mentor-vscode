import * as vscode from 'vscode';
import { Edit, FormattingOptions, applyEdits, findNodeAtLocation, modify, parseTree } from 'jsonc-parser';
import { REPOSITORY_CONFIGURATION_PATH, RepositoryConfigurationService } from './repository-configuration-service';

/**
 * The URL of the JSON schema of the configuration file, which a new file names.
 */
export const REPOSITORY_CONFIGURATION_SCHEMA_URL = 'https://w3id.org/mentor-vscode/config/schema.json';

/**
 * The text a new configuration file starts from.
 */
const NEW_CONFIGURATION_TEXT = `{\n  "$schema": "${REPOSITORY_CONFIGURATION_SCHEMA_URL}"\n}\n`;

/**
 * Writes entries into the validation section of `.mentor/config.json`, as the quick fixes on
 * validation results do: each entry is one undoable edit of the file, which is created when it is
 * missing, saved so that the entry applies, and shown with the entry selected.
 */
export class RepositoryConfigurationEditor {
	/**
	 * @param _configurationService The service that knows where the configuration file is.
	 */
	constructor(private readonly _configurationService: RepositoryConfigurationService) { }

	/**
	 * Adds an entry at the end of a list of the validation section.
	 * @param section The list: `exclusions` or `suppressions`.
	 * @param entry The entry, as it is written to the file.
	 * @returns Whether the entry was added.
	 */
	async addValidationEntry(section: 'exclusions' | 'suppressions', entry: object): Promise<boolean> {
		const uri = this._configurationService.configurationUri;

		if (!uri) {
			vscode.window.showErrorMessage(`${REPOSITORY_CONFIGURATION_PATH} needs a workspace folder.`);

			return false;
		}

		const exists = await this._exists(uri);
		const text = exists ? (await vscode.workspace.openTextDocument(uri)).getText() : NEW_CONFIGURATION_TEXT;
		let edits: Edit[];

		try {
			edits = RepositoryConfigurationEditor.createEdits(text, section, entry);
		} catch {
			vscode.window.showErrorMessage(`The entry cannot be added: "validation.${section}" in ${REPOSITORY_CONFIGURATION_PATH} is not a list.`);

			return false;
		}

		const isApplied = await vscode.workspace.applyEdit(exists ? await this._toWorkspaceEdit(uri, edits) : this._toNewFileEdit(uri, applyEdits(text, edits)));

		if (!isApplied) {
			return false;
		}

		const document = await vscode.workspace.openTextDocument(uri);

		await document.save();
		await this._showLastEntry(document, section);

		return true;
	}

	/**
	 * Creates the edits that add an entry at the end of a list of the validation section, creating
	 * the section and the list when they are missing. The indentation of the text is kept.
	 * @param text The text of the configuration file.
	 * @param section The list: `exclusions` or `suppressions`.
	 * @param entry The entry.
	 * @returns The edits, by offset in the text.
	 * @throws When the section or the list is not of the expected type.
	 */
	static createEdits(text: string, section: 'exclusions' | 'suppressions', entry: object): Edit[] {
		return modify(text, ['validation', section, -1], entry, {
			formattingOptions: RepositoryConfigurationEditor._getFormattingOptions(text),
			isArrayInsertion: true,
		});
	}

	/**
	 * Gives the formatting options that keep the indentation of a text: tabs, or the number of
	 * spaces of its first indented line, or two spaces when nothing is indented.
	 * @param text The text.
	 */
	private static _getFormattingOptions(text: string): FormattingOptions {
		const indentation = /^([ \t]+)\S/m.exec(text)?.[1];
		const eol = text.includes('\r\n') ? '\r\n' : '\n';

		if (indentation?.startsWith('\t')) {
			return { insertSpaces: false, tabSize: 1, eol };
		}

		return { insertSpaces: true, tabSize: indentation?.length ?? 2, eol };
	}

	/**
	 * Converts the edits of the text of an existing file into an edit of its document.
	 * @param uri The URI of the file.
	 * @param edits The edits, by offset.
	 */
	private async _toWorkspaceEdit(uri: vscode.Uri, edits: Edit[]): Promise<vscode.WorkspaceEdit> {
		const document = await vscode.workspace.openTextDocument(uri);
		const result = new vscode.WorkspaceEdit();

		for (const edit of edits) {
			const range = new vscode.Range(document.positionAt(edit.offset), document.positionAt(edit.offset + edit.length));

			result.replace(uri, range, edit.content);
		}

		return result;
	}

	/**
	 * Creates the edit that creates a missing file with a text.
	 * @param uri The URI of the file.
	 * @param text The text.
	 */
	private _toNewFileEdit(uri: vscode.Uri, text: string): vscode.WorkspaceEdit {
		const result = new vscode.WorkspaceEdit();

		result.createFile(uri, { ignoreIfExists: true });
		result.insert(uri, new vscode.Position(0, 0), text);

		return result;
	}

	/**
	 * Shows the configuration file with the last entry of a list selected.
	 * @param document The document of the file.
	 * @param section The list.
	 */
	private async _showLastEntry(document: vscode.TextDocument, section: 'exclusions' | 'suppressions'): Promise<void> {
		const tree = parseTree(document.getText());
		const list = tree ? findNodeAtLocation(tree, ['validation', section]) : undefined;
		const entry = list?.children?.[list.children.length - 1];
		const editor = await vscode.window.showTextDocument(document);

		if (entry) {
			const selection = new vscode.Selection(document.positionAt(entry.offset), document.positionAt(entry.offset + entry.length));

			editor.selection = selection;
			editor.revealRange(selection, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
		}
	}

	/**
	 * Whether a file exists.
	 * @param uri The URI of the file.
	 */
	private async _exists(uri: vscode.Uri): Promise<boolean> {
		try {
			await vscode.workspace.fs.stat(uri);

			return true;
		} catch {
			return false;
		}
	}
}
