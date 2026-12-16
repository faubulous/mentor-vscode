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
		const edit = await renameToConformingIri.createEdit(documentUri, position, iri, expected);

		if (edit) {
			await vscode.workspace.applyEdit(edit);
		}
	},

	/**
	 * Create the edit that renames a resource to another IRI in the same namespace, through the
	 * rename provider of the document. Shows an error when it cannot be renamed.
	 * @param documentUri The document the resource is described in.
	 * @param position The position of the resource in the document.
	 * @param iri The IRI of the resource.
	 * @param expected The IRI to rename it to.
	 * @returns The edit, or `undefined` when the resource cannot be renamed.
	 */
	createEdit: async (documentUri: vscode.Uri, position: vscode.Position, iri: string, expected: string): Promise<vscode.WorkspaceEdit | undefined> => {
		const namespace = Uri.getNamespaceIri(iri);

		if (Uri.getNamespaceIri(expected) !== namespace) {
			vscode.window.showErrorMessage(`<${iri}> cannot be renamed to <${expected}>: the namespaces differ.`);
			return undefined;
		}

		const localPart = expected.substring(namespace.length);
		const edit = await vscode.commands.executeCommand<vscode.WorkspaceEdit | undefined>('vscode.executeDocumentRenameProvider', documentUri, position, localPart);

		if (!edit || edit.size === 0) {
			vscode.window.showErrorMessage(`<${iri}> could not be renamed.`);
			return undefined;
		}

		return edit;
	}
};
