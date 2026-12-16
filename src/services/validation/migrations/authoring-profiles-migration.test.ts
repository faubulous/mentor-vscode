import { describe, expect, test, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { AuthoringProfilesMigration } from '@src/services/validation/migrations/authoring-profiles-migration';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));
vi.mock('@src/utilities/vscode/config', () => ({
	getConfig: vi.fn(),
}));

const OLD_KEY = 'shacl.validation';

const NEW_KEY = 'authoring.profiles';

/**
 * Runs the migration against a configuration double whose `inspect` returns the
 * supplied per-scope values per key, and returns every recorded `update` call.
 */
async function migrate(inspectByKey: Record<string, any>) {
	const updates: { key: string; value: any; target: number }[] = [];

	const config = {
		inspect: vi.fn((key: string) => inspectByKey[key] ?? {}),
		update: vi.fn(async (key: string, value: any, target: number) => {
			updates.push({ key, value, target });
		}),
	};

	const { getConfig } = await import('@src/utilities/vscode/config');
	(getConfig as any).mockReturnValue(config);

	await new AuthoringProfilesMigration().migrate();

	return updates;
}

describe('AuthoringProfilesMigration', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	test('moves workspace profiles to the new key and clears the old key', async () => {
		const updates = await migrate({
			[OLD_KEY]: { workspaceValue: { profiles: { 'a': { name: 'A', shapes: ['workspace:///a.ttl'] } } } },
		});

		expect(updates).toEqual([
			{ key: NEW_KEY, value: { 'a': { name: 'A', shapes: ['workspace:///a.ttl'] } }, target: vscode.ConfigurationTarget.Workspace },
			{ key: OLD_KEY, value: undefined, target: vscode.ConfigurationTarget.Workspace },
		]);
	});

	test('migrates each scope separately', async () => {
		const updates = await migrate({
			[OLD_KEY]: {
				globalValue: { profiles: { 'user': { name: 'User' } } },
				workspaceValue: { profiles: { 'team': { name: 'Team' } } },
			},
		});

		const globalWrite = updates.find(u => u.key === NEW_KEY && u.target === vscode.ConfigurationTarget.Global);
		const workspaceWrite = updates.find(u => u.key === NEW_KEY && u.target === vscode.ConfigurationTarget.Workspace);

		expect(globalWrite?.value).toEqual({ 'user': { name: 'User' } });
		expect(workspaceWrite?.value).toEqual({ 'team': { name: 'Team' } });
	});

	test('keeps a profile already stored under the new key on an id collision', async () => {
		const updates = await migrate({
			[OLD_KEY]: { workspaceValue: { profiles: { 'a': { name: 'Old A' }, 'b': { name: 'Old B' } } } },
			[NEW_KEY]: { workspaceValue: { 'a': { name: 'New A' } } },
		});

		const write = updates.find(u => u.key === NEW_KEY);

		expect(write?.value).toEqual({ 'a': { name: 'New A' }, 'b': { name: 'Old B' } });
	});

	test('clears an old value without profiles and writes nothing new', async () => {
		const updates = await migrate({
			[OLD_KEY]: { workspaceValue: {} },
		});

		expect(updates).toEqual([
			{ key: OLD_KEY, value: undefined, target: vscode.ConfigurationTarget.Workspace },
		]);
	});

	test('leaves a legacy value that has not been converted yet in place', async () => {
		const updates = await migrate({
			[OLD_KEY]: { globalValue: { defaults: ['workspace:///core.ttl'] } },
		});

		expect(updates).toHaveLength(0);
	});

	test('is a no-op when the old key is not stored', async () => {
		const updates = await migrate({
			[NEW_KEY]: { workspaceValue: { 'a': { name: 'A' } } },
		});

		expect(updates).toHaveLength(0);
	});
});
