import * as vscode from 'vscode';
import { SH } from '@faubulous/mentor-rdf';
import { ValidationSeverity } from '@src/services/core/configuration/validation-severity';
import { addValidationConfigurationEntry } from './add-validation-configuration-entry';

/**
 * The severities of the configuration, from the highest to the lowest.
 */
const SEVERITIES: readonly ValidationSeverity[] = ['Violation', 'Warning', 'Info'];

/**
 * Asks for a severity below the current one of a shape's results and adds a severity override
 * for the shape, in all files, to `.mentor/config.json`.
 */
export const lowerShapeSeverity = {
	id: 'mentor.command.lowerShapeSeverity',
	handler: async (shape: string, shapeLabel: string, currentSeverity: string) => {
		const current = SEVERITIES.findIndex(severity => SH[severity] === currentSeverity);
		const lower = SEVERITIES.slice(current + 1);

		if (current < 0 || lower.length === 0) {
			return;
		}

		const severity = await vscode.window.showQuickPick(lower, { title: `Lower the severity of ${shapeLabel}` });

		if (severity) {
			await addValidationConfigurationEntry.handler('suppressions', { shape, severity });
		}
	}
};
