import * as vscode from 'vscode';
import { Uri } from '@faubulous/mentor-rdf';

/**
 * Renames a resource to the IRI its IRI shape gives it, in the document and in every other
 * document that references it, as one edit. The rename keeps the namespace and replaces the local
 * part, so it is offered only when the expected IRI has the same namespace.
 */
export const renameToConformingIri = {
	id: 'mentor.command.renameToConformingIri',
	handler: async (documentUri: vscode.Uri, position: vscode.Position, iri: string, expected: string) => {
		const namespace = Uri.getNamespaceIri(iri);

		if (Uri.getNamespaceIri(expected) !== namespace) {
			vscode.window.showErrorMessage(`<${iri}> cannot be renamed to <${expected}>: the namespaces differ.`);
			return;
		}

		const localPart = expected.substring(namespace.length);
		const edit = await vscode.commands.executeCommand<vscode.WorkspaceEdit | undefined>('vscode.executeDocumentRenameProvider', documentUri, position, localPart);

		if (!edit || edit.size === 0) {
			vscode.window.showErrorMessage(`<${iri}> could not be renamed.`);
			return;
		}

		await vscode.workspace.applyEdit(edit);
	}
};
