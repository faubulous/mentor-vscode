import * as vscode from 'vscode';

/**
 * Renames a prefix to the empty prefix (`:`) in its declaration and in every prefixed name of the
 * document, through the rename provider of the document. The rename box of VS Code does not accept
 * an empty name, so this is the way to it besides typing `:` there.
 */
export const makeDefaultPrefix = {
	id: 'mentor.command.makeDefaultPrefix',
	handler: async (documentUri: vscode.Uri, position: vscode.Position) => {
		try {
			const edit = await vscode.commands.executeCommand<vscode.WorkspaceEdit | undefined>('vscode.executeDocumentRenameProvider', documentUri, position, ':');

			if (edit && edit.size > 0) {
				await vscode.workspace.applyEdit(edit);
			}
		} catch (error) {
			vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
		}
	}
};
