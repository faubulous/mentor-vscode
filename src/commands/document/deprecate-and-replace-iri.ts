import * as vscode from 'vscode';
import { container } from 'tsyringe';
import { ServiceToken } from '@src/services/tokens';
import { IDocumentContextService } from '@src/services/document';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { TurtleDeprecationService } from '@src/languages/turtle/services/turtle-deprecation-service';
import { renameToConformingIri } from '@src/commands/document/rename-to-conforming-iri';
import { appendWorkspaceEdit } from '@src/utilities/vscode/edit';

/**
 * Replaces a resource by the IRI its IRI shape gives it and keeps the old IRI as a deprecated
 * resource: the resource and every reference to it in the workspace are renamed, and the document
 * states `‹old› owl:deprecated true ; dcterms:isReplacedBy ‹new› .`, all in one edit. Consumers
 * outside the workspace that use the old IRI find what replaced it.
 */
export const deprecateAndReplaceIri = {
	id: 'mentor.command.deprecateAndReplaceIri',
	handler: async (documentUri: vscode.Uri, position: vscode.Position, iri: string, expected: string) => {
		const document = await vscode.workspace.openTextDocument(documentUri);
		const contextService = container.resolve<IDocumentContextService>(ServiceToken.DocumentContextService);
		const context = contextService.getDocumentContext(document, TurtleDocument);

		if (!context) {
			vscode.window.showErrorMessage('The document context could not be retrieved.');
			return;
		}

		const deprecationService = container.resolve<TurtleDeprecationService>(ServiceToken.TurtleDeprecationService);
		const deprecation = await deprecationService.createDeprecationEdit(document, context, iri, expected);

		if (!deprecation) {
			vscode.window.showErrorMessage(`<${iri}> is not described in the document.`);
			return;
		}

		const edit = await renameToConformingIri.createEdit(documentUri, position, iri, expected);

		if (edit) {
			appendWorkspaceEdit(edit, deprecation);

			await vscode.workspace.applyEdit(edit);
		}
	}
};
