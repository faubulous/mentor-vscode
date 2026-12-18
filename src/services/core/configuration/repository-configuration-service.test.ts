import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';
import { WorkspaceUri } from '@src/providers/workspace-uri';
import { EMPTY_REPOSITORY_CONFIGURATION } from './repository-configuration';
import { INVALID_CONFIGURATION_CODE, RepositoryConfigurationService } from './repository-configuration-service';

const ROOT = vscode.Uri.parse('file:///repo');

/**
 * The text the fake file system serves as `.mentor/config.json`; `undefined` for no file.
 */
let fileText: string | undefined;

/**
 * The services a test created, disposed after it.
 */
const services: RepositoryConfigurationService[] = [];

/**
 * Creates a service and reads the configuration file.
 */
async function createService(): Promise<RepositoryConfigurationService> {
	const service = new RepositoryConfigurationService();

	services.push(service);
	await service.initialize();

	return service;
}

describe('RepositoryConfigurationService', () => {
	beforeEach(() => {
		fileText = undefined;
		WorkspaceUri.rootUri = ROOT;

		vi.spyOn(vscode.workspace.fs, 'readFile').mockImplementation(async () => {
			if (fileText === undefined) {
				throw new Error('file not found');
			}

			return new TextEncoder().encode(fileText);
		});
	});

	afterEach(() => {
		services.splice(0).forEach(service => service.dispose());
		WorkspaceUri.rootUri = undefined;
		vi.restoreAllMocks();
	});

	test('has an empty configuration without a file', async () => {
		const service = await createService();

		expect(service.configuration).toEqual(EMPTY_REPOSITORY_CONFIGURATION);
		expect(service.isFileValid).toBe(true);
	});

	test('reads the file at the workspace root', async () => {
		fileText = JSON.stringify({ validation: { exclusions: [{ data: ['archive/**'] }] } });

		const service = await createService();

		expect(service.configurationUri?.toString()).toBe('file:///repo/.mentor/config.json');
		expect(service.configuration?.validation.exclusions).toEqual([{ kind: 'data', data: ['archive/**'], reason: undefined }]);
	});

	test('keeps the last valid configuration while the file is invalid', async () => {
		fileText = JSON.stringify({ validation: { exclusions: [{ data: ['archive/**'] }] } });

		const service = await createService();
		const valid = service.configuration;
		const listener = vi.fn();

		service.onDidChange(listener);
		fileText = '{ "validation": ';
		await service.reload();

		expect(service.configuration).toBe(valid);
		expect(service.isFileValid).toBe(false);
		expect(listener).not.toHaveBeenCalled();
	});

	test('has no configuration when the file has been invalid since startup', async () => {
		fileText = '{ "validation": [] }';

		const service = await createService();

		expect(service.configuration).toBeUndefined();
	});

	test('fires a change when the configuration in effect changes, and falls back to empty when the file is deleted', async () => {
		fileText = JSON.stringify({ validation: { exclusions: [{ data: ['archive/**'] }] } });

		const service = await createService();
		const listener = vi.fn();

		service.onDidChange(listener);
		fileText = undefined;
		await service.reload();

		expect(listener).toHaveBeenCalledTimes(1);
		expect(service.configuration).toEqual(EMPTY_REPOSITORY_CONFIGURATION);
	});

	test('reports an invalid entry in the file, at the entry', async () => {
		fileText = '{\n  "validation": {\n    "exclusions": [ { "data": [] } ]\n  }\n}';

		const service = await createService();
		const diagnostics = vscode.languages.getDiagnostics(service.configurationUri!);

		expect(service.configuration?.validation.exclusions).toEqual([]);
		expect(diagnostics).toHaveLength(1);
		expect(diagnostics[0]).toMatchObject({ code: INVALID_CONFIGURATION_CODE, source: 'Mentor' });
		expect(diagnostics[0].range.start).toMatchObject({ line: 2, character: 20 });
	});
});
