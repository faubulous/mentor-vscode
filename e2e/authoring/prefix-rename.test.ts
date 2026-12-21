import * as assert from 'assert';
import * as vscode from 'vscode';
import { activateMentor, waitFor, waitForIndexing } from '../helpers';

/**
 * Renaming prefixes to and from the empty prefix in a real extension host: the rename box of
 * VS Code does not accept an empty name, so the rename provider reads `:` as the empty prefix.
 * `data/plant.ttl` declares the empty prefix on its third line.
 */
suite('Prefix rename', () => {
	let plantUri: vscode.Uri;

	suiteSetup(async () => {
		await activateMentor();
		await waitForIndexing();

		plantUri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders![0].uri, 'data', 'plant.ttl');
	});

	setup(async () => {
		await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(plantUri));
	});

	teardown(async () => {
		await vscode.commands.executeCommand('workbench.action.files.revert');
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
	});

	/**
	 * Renames the prefix at a position through the rename provider and gives the text afterwards.
	 * @param position A position on the prefix.
	 * @param newName The new name, as typed in the rename box.
	 */
	async function renamePrefix(position: vscode.Position, newName: string): Promise<string> {
		const edit = await vscode.commands.executeCommand<vscode.WorkspaceEdit>('vscode.executeDocumentRenameProvider', plantUri, position, newName);

		await vscode.workspace.applyEdit(edit);

		return (await vscode.workspace.openTextDocument(plantUri)).getText();
	}

	test('renames the empty prefix and makes it the default prefix again', async () => {
		const renamed = await renamePrefix(new vscode.Position(2, 7), 'plant');

		assert.match(renamed, /^PREFIX plant: <https:\/\/example\.org\/plant#>$/m);
		assert.match(renamed, /^plant:Pump a plant:Equipment/m);

		const action = await waitFor(async () => {
			const range = new vscode.Range(2, 8, 2, 8);
			const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>('vscode.executeCodeActionProvider', plantUri, range);

			return actions.find(candidate => candidate.title === 'Make plant: the default prefix (:)') ?? false;
		}, { label: 'the code action that makes plant: the default prefix', timeoutMs: 30000 }) as vscode.CodeAction;

		await vscode.commands.executeCommand(action.command!.command, ...action.command!.arguments!);

		const restored = (await vscode.workspace.openTextDocument(plantUri)).getText();

		assert.match(restored, /^PREFIX : <https:\/\/example\.org\/plant#>$/m);
		assert.match(restored, /^:Pump a :Equipment/m);
	});

	test('refuses to rename a prefix to one that is declared for another namespace', async () => {
		await assert.rejects(renamePrefix(new vscode.Position(1, 8), ':'), /The prefix ':' is already declared for <https:\/\/example\.org\/plant#>/);
	});
});
