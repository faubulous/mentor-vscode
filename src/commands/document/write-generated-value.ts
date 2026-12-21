import * as vscode from 'vscode';
import { container } from 'tsyringe';
import { ServiceToken } from '@src/services/tokens';
import { IDocumentContextService } from '@src/services/document';
import { PropertyValue } from '@src/services/validation/property-value';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { TurtlePropertyValueService } from '@src/languages/turtle/services/turtle-property-value-service';

/**
 * Writes the value a value shape generates for a property of a resource: in place of the values
 * the property has, or as a new property of the resource.
 */
export const writeGeneratedValue = {
	id: 'mentor.command.writeGeneratedValue',
	handler: async (documentUri: vscode.Uri, subject: string, value: PropertyValue) => {
		const document = await vscode.workspace.openTextDocument(documentUri);
		const contextService = container.resolve<IDocumentContextService>(ServiceToken.DocumentContextService);
		const context = contextService.getDocumentContext(document, TurtleDocument);

		if (!context) {
			vscode.window.showErrorMessage('The document context could not be retrieved.');
			return;
		}

		const valueService = container.resolve<TurtlePropertyValueService>(ServiceToken.TurtlePropertyValueService);
		const edit = valueService.createSetValuesEdit(document, context, subject, [value]);

		if (!edit) {
			vscode.window.showErrorMessage(`<${subject}> is not described in the document.`);
			return;
		}

		await vscode.workspace.applyEdit(edit);
	}
};
