import * as vscode from 'vscode';
import { container } from 'tsyringe';
import { ServiceToken } from '@src/services/tokens';
import { IDocumentContextService } from '@src/services/document';
import { IriShapeService } from '@src/services/validation/iri-shape-service';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { TurtlePropertyValueService } from '@src/languages/turtle/services/turtle-property-value-service';
import { renameToConformingIri } from '@src/commands/document/rename-to-conforming-iri';
import { appendWorkspaceEdit } from '@src/utilities/vscode/edit';

/**
 * Fixes the IRI and value results of one resource or of a whole document in one edit: generates
 * the values that are pending or do not conform and renames nonconforming IRIs, in the order the
 * templates read each other. Collisions are left as they are.
 */
export const fixAllIriIssues = {
	id: 'mentor.command.fixAllIriIssues',
	handler: async (documentUri: vscode.Uri, subject?: string) => {
		const edit = await fixAllIriIssues.createEdit(documentUri, subject);

		if (!edit || edit.size === 0) {
			vscode.window.showInformationMessage('There are no IRI or value issues to fix.');
			return;
		}

		await vscode.workspace.applyEdit(edit);
	},

	/**
	 * Create the edit that fixes the IRI and value results of a resource or a document, as the
	 * last validation of the document gave them.
	 * @param documentUri The document.
	 * @param subject The IRI of the resource to fix; all resources of the document when not given.
	 * @returns The edit, or `undefined` when the document context cannot be retrieved.
	 */
	createEdit: async (documentUri: vscode.Uri, subject?: string): Promise<vscode.WorkspaceEdit | undefined> => {
		const document = await vscode.workspace.openTextDocument(documentUri);
		const context = container.resolve<IDocumentContextService>(ServiceToken.DocumentContextService).getDocumentContext(document, TurtleDocument);

		if (!context) {
			return undefined;
		}

		const iriShapeService = container.resolve<IriShapeService>(ServiceToken.IriShapeService);
		const valueService = container.resolve<TurtlePropertyValueService>(ServiceToken.TurtlePropertyValueService);
		const edit = new vscode.WorkspaceEdit();

		for (const fix of iriShapeService.planFixes(context, subject)) {
			const valuesEdit = fix.values.length > 0 ? valueService.createSetValuesEdit(document, context, fix.subject, fix.values) : undefined;
			// The last character of the subject, since the rename provider renames the prefix of a
			// prefixed name when the position is on the prefix.
			const end = fix.newIri ? context.subjects.first(fix.subject)?.end : undefined;
			const renameEdit = fix.newIri && end ? await renameToConformingIri.createRenameEdit(documentUri, new vscode.Position(end.line, end.character - 1), fix.subject, fix.newIri) : undefined;

			for (const part of [valuesEdit, renameEdit]) {
				if (part) {
					appendWorkspaceEdit(edit, part);
				}
			}
		}

		return edit;
	}
};
