import * as vscode from 'vscode';
import { container } from 'tsyringe';
import { ServiceToken } from '@src/services/tokens';
import { IDocumentContextService } from '@src/services/document';
import { IriShapeService } from '@src/services/validation/iri-shape-service';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { TurtlePropertyValueService } from '@src/languages/turtle/services/turtle-property-value-service';
import { appendWorkspaceEdit } from '@src/utilities/vscode/edit';

/**
 * Adds the values that value shapes generate to every property without a value of the resources of
 * a document, in one edit. Values a resource has are never changed.
 */
export const addGeneratedValues = {
	id: 'mentor.command.addGeneratedValues',
	handler: async (documentUri: vscode.Uri) => {
		const document = await vscode.workspace.openTextDocument(documentUri);
		const contextService = container.resolve<IDocumentContextService>(ServiceToken.DocumentContextService);
		const context = contextService.getDocumentContext(document, TurtleDocument);

		if (!context) {
			vscode.window.showErrorMessage('The document context could not be retrieved.');
			return;
		}

		const iriShapeService = container.resolve<IriShapeService>(ServiceToken.IriShapeService);
		const valueService = container.resolve<TurtlePropertyValueService>(ServiceToken.TurtlePropertyValueService);
		const edit = new vscode.WorkspaceEdit();

		for (const [subject, values] of iriShapeService.mintPendingValues(context)) {
			const subjectEdit = valueService.createSetValuesEdit(document, context, subject, values);

			if (subjectEdit) {
				appendWorkspaceEdit(edit, subjectEdit);
			}
		}

		if (edit.size === 0) {
			vscode.window.showInformationMessage('There are no values to generate in this file.');
			return;
		}

		await vscode.workspace.applyEdit(edit);
	}
};
