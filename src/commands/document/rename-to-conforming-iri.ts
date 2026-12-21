import * as vscode from 'vscode';
import { container } from 'tsyringe';
import { Uri } from '@faubulous/mentor-rdf';
import { ServiceToken } from '@src/services/tokens';
import { IDocumentContextService } from '@src/services/document';
import { IriShapeService } from '@src/services/validation/iri-shape-service';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { TurtlePropertyValueService } from '@src/languages/turtle/services/turtle-property-value-service';
import { appendWorkspaceEdit } from '@src/utilities/vscode/edit';

/**
 * Renames a resource to the IRI its IRI shape gives it, in the document and in every other
 * document that references it, as one edit. The rename keeps the namespace and replaces the local
 * part, so it is offered only when the expected IRI has the same namespace. The values of the
 * resource that value shapes make from its IRI (`{$this}`) follow in the same edit.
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
	 * rename provider of the document, and updates its values that read `{$this}`. Shows an error
	 * when it cannot be renamed.
	 * @param documentUri The document the resource is described in.
	 * @param position The position of the resource in the document.
	 * @param iri The IRI of the resource.
	 * @param expected The IRI to rename it to.
	 * @returns The edit, or `undefined` when the resource cannot be renamed.
	 */
	createEdit: async (documentUri: vscode.Uri, position: vscode.Position, iri: string, expected: string): Promise<vscode.WorkspaceEdit | undefined> => {
		if (Uri.getNamespaceIri(expected) !== Uri.getNamespaceIri(iri)) {
			vscode.window.showErrorMessage(`<${iri}> cannot be renamed to <${expected}>: the namespaces differ.`);
			return undefined;
		}

		const edit = await renameToConformingIri.createRenameEdit(documentUri, position, iri, expected);

		if (!edit) {
			vscode.window.showErrorMessage(`<${iri}> could not be renamed.`);
			return undefined;
		}

		const valuesEdit = await createRenamedValuesEdit(documentUri, iri, expected);

		if (valuesEdit) {
			appendWorkspaceEdit(edit, valuesEdit);
		}

		return edit;
	},

	/**
	 * Create the edit that only renames a resource to another IRI in the same namespace, through
	 * the rename provider of the document; its values are not updated.
	 * @param documentUri The document the resource is described in.
	 * @param position The position of the resource in the document.
	 * @param iri The IRI of the resource.
	 * @param expected The IRI to rename it to.
	 * @returns The edit, or `undefined` when the namespaces differ or the resource cannot be renamed.
	 */
	createRenameEdit: async (documentUri: vscode.Uri, position: vscode.Position, iri: string, expected: string): Promise<vscode.WorkspaceEdit | undefined> => {
		const namespace = Uri.getNamespaceIri(iri);

		if (Uri.getNamespaceIri(expected) !== namespace) {
			return undefined;
		}

		const localPart = expected.substring(namespace.length);
		const edit = await vscode.commands.executeCommand<vscode.WorkspaceEdit | undefined>('vscode.executeDocumentRenameProvider', documentUri, position, localPart);

		return edit && edit.size > 0 ? edit : undefined;
	}
};

/**
 * Create the edit that gives the values of a resource that read `{$this}` the values of its new
 * IRI, where they conform to their value shape now.
 * @param documentUri The document the resource is described in.
 * @param iri The IRI of the resource.
 * @param newIri The IRI it is renamed to.
 * @returns The edit, or `undefined` when no value changes.
 */
async function createRenamedValuesEdit(documentUri: vscode.Uri, iri: string, newIri: string): Promise<vscode.WorkspaceEdit | undefined> {
	const document = await vscode.workspace.openTextDocument(documentUri);
	const context = container.resolve<IDocumentContextService>(ServiceToken.DocumentContextService).getDocumentContext(document, TurtleDocument);
	const values = context ? container.resolve<IriShapeService>(ServiceToken.IriShapeService).getRenamedValues(context, iri, newIri) : [];

	if (!context || values.length === 0) {
		return undefined;
	}

	return container.resolve<TurtlePropertyValueService>(ServiceToken.TurtlePropertyValueService).createSetValuesEdit(document, context, iri, values);
}
