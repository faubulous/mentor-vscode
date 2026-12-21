import * as vscode from 'vscode';

/**
 * Add the text edits of one workspace edit to another, so that both are applied as one edit.
 * @param target The workspace edit to add to.
 * @param source The workspace edit whose text edits are added.
 */
export function appendWorkspaceEdit(target: vscode.WorkspaceEdit, source: vscode.WorkspaceEdit): void {
	for (const [uri, edits] of source.entries()) {
		for (const edit of edits) {
			target.replace(uri, edit.range, edit.newText);
		}
	}
}

/**
 * Get the delta of lines caused by a workspace edit.
 * @param edit A workspace edit.
 * @returns The delta of lines caused by the edit.
 */
export function calculateLineOffset(edit: vscode.WorkspaceEdit): number {
	let lineOffset = 0;

	for (const [, edits] of edit.entries()) {
		for (const e of edits) {
			const startLine = e.range.start.line;
			const endLine = e.range.end.line;

			if (e.newText === '') {
				// Deletion
				lineOffset -= (endLine - startLine);
			} else {
				// Insertion or Replacement
				const newLines = e.newText.split('\n').length - 1;
				lineOffset += newLines - (endLine - startLine);
			}
		}
	}

	return lineOffset;
}