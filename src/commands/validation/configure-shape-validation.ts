import * as vscode from 'vscode';

/**
 * Asks how to configure the validation of a shape, such as by lowering its severity or excluding
 * it from files, and runs the command that writes the chosen entry into `.mentor/config.json`.
 */
export const configureShapeValidation = {
	id: 'mentor.command.configureShapeValidation',
	handler: async (shapeLabel: string, choices: vscode.Command[]) => {
		const items = choices.map(choice => ({ label: choice.title, choice }));
		const picked = await vscode.window.showQuickPick(items, { title: `Configure validation of ${shapeLabel}` });

		if (picked) {
			await vscode.commands.executeCommand(picked.choice.command, ...picked.choice.arguments ?? []);
		}
	}
};
