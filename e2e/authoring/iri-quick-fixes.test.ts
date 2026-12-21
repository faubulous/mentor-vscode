import * as assert from 'assert';
import * as vscode from 'vscode';
import { activateMentor, waitFor, waitForIndexing } from '../helpers';

/**
 * The codes of the results that the quick fixes of IRI and value results fix.
 */
const FIXABLE_CODES = ['NonconformingIri', 'PendingValue', 'NonconformingValue'];

/**
 * The quick fixes of IRI and value results, applied in a real extension host: the rename provider
 * and the edits they combine only meet there. `data/plant.ttl` names `:Pump` against the IRI shape
 * of `shapes/equipment.ttl`, which expects `:WaterPump`, and leaves values pending or wrong.
 */
suite('IRI quick fixes', () => {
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
	 * Waits for the code action with a title on the `NonconformingIri` diagnostic of `:Pump`.
	 * @param title The title of the code action.
	 */
	async function getPumpAction(title: string): Promise<vscode.CodeAction> {
		return waitFor(async () => {
			const diagnostic = vscode.languages.getDiagnostics(plantUri).find(d => d.code === 'NonconformingIri');
			const actions = diagnostic ? await vscode.commands.executeCommand<vscode.CodeAction[]>('vscode.executeCodeActionProvider', plantUri, diagnostic.range) : [];

			return actions.find(action => action.title === title) ?? false;
		}, { label: `the code action '${title}'`, timeoutMs: 30000 }) as Promise<vscode.CodeAction>;
	}

	/**
	 * Runs the command of a code action and gives the text of the document afterwards.
	 * @param action The code action.
	 */
	async function apply(action: vscode.CodeAction): Promise<string> {
		await vscode.commands.executeCommand(action.command!.command, ...action.command!.arguments!);

		return (await vscode.workspace.openTextDocument(plantUri)).getText();
	}

	test('renames :Pump to :WaterPump with the value that reads its IRI', async () => {
		const text = await apply(await getPumpAction('Rename to :WaterPump'));

		assert.match(text, /^:WaterPump a :Equipment/m);
		assert.match(text, /rdfs:seeAlso <https:\/\/example\.org\/docs\/WaterPump> \./);
		assert.doesNotMatch(text, /WaterPump:/, 'the prefix is not renamed');
	});

	test('deprecates :Pump and replaces it by :WaterPump', async () => {
		const text = await apply(await getPumpAction('Deprecate and replace with :WaterPump'));

		assert.match(text, /^:WaterPump a :Equipment/m);
		assert.match(text, /^:Pump owl:deprecated true ; dcterms:isReplacedBy :WaterPump \.$/m);
		assert.match(text, /^PREFIX owl: /m);
	});

	test('fixes all IRI and value issues of the file in one edit', async () => {
		await getPumpAction('Fix all IRI and value issues of :Pump');

		const text = await apply({ title: 'Fix all', command: { title: 'Fix all', command: 'mentor.command.fixAllIriIssues', arguments: [plantUri] } });

		assert.match(text, /^:WaterPump a :Equipment/m);
		assert.match(text, /rdfs:comment "Q-0007 Water pump"/);
		assert.doesNotMatch(text, /"X-1"/, 'the notation that does not conform is replaced');
		assert.deepStrictEqual(text.match(/Q-004\d/g)?.sort(), ['Q-0042', 'Q-0042', 'Q-0043', 'Q-0043'], 'two new notations, each also read by a comment');

		await waitFor(() => !vscode.languages.getDiagnostics(plantUri).some(d => FIXABLE_CODES.includes(String(d.code))), { label: 'no fixable results', timeoutMs: 30000 });
	});
});
