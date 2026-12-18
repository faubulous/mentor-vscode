import { describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';
import { applyEdits } from 'jsonc-parser';
import { RepositoryConfigurationEditor } from './repository-configuration-editor';

const SUPPRESSION = { focusNode: 'https://example.org/plant#Pump', shape: 'https://example.org/shapes#ClassShape', constraint: 'NonconformingIri' };

/**
 * Adds an entry to a configuration text, as the editor does.
 * @param text The text.
 * @param section The list to add to.
 * @param entry The entry.
 */
function addEntry(text: string, section: 'exclusions' | 'suppressions', entry: object): string {
	return applyEdits(text, RepositoryConfigurationEditor.createEdits(text, section, entry));
}

describe('RepositoryConfigurationEditor', () => {
	test('creates the validation section and the list when they are missing', () => {
		const text = addEntry('{\n  "$schema": "https://w3id.org/mentor-vscode/config/schema.json"\n}\n', 'suppressions', SUPPRESSION);

		expect(JSON.parse(text)).toEqual({
			$schema: 'https://w3id.org/mentor-vscode/config/schema.json',
			validation: { suppressions: [SUPPRESSION] },
		});
	});

	test('adds an entry at the end of a list and keeps the indentation and the other entries', () => {
		const before = '{\n\t"validation": {\n\t\t"exclusions": [\n\t\t\t{ "data": ["archive/**"] }\n\t\t]\n\t}\n}\n';
		const text = addEntry(before, 'exclusions', { shape: SUPPRESSION.shape, files: ['vendor/**'] });

		expect(JSON.parse(text).validation.exclusions).toEqual([{ data: ['archive/**'] }, { shape: SUPPRESSION.shape, files: ['vendor/**'] }]);
		expect(text).toContain('\n\t\t\t{\n\t\t\t\t"shape"');
		expect(text).not.toMatch(/^ +/m);
	});

	test('cannot add to a list that is not one', () => {
		expect(() => RepositoryConfigurationEditor.createEdits('{ "validation": { "suppressions": 5 } }', 'suppressions', SUPPRESSION)).toThrow();
	});

	test('adds nothing without a workspace root', async () => {
		const showErrorMessage = vi.spyOn(vscode.window, 'showErrorMessage');
		const editor = new RepositoryConfigurationEditor({ configurationUri: undefined } as any);

		expect(await editor.addValidationEntry('suppressions', SUPPRESSION)).toBe(false);
		expect(showErrorMessage).toHaveBeenCalled();
	});
});
