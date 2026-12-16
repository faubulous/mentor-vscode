import * as vscode from 'vscode';
import { getConfig } from '@src/utilities/vscode/config';
import { ISettingsMigration } from '@src/services/core/settings-migration.interface';
import { AUTHORING_PROFILES_SETTING, AuthoringProfiles, ShaclValidationSettings } from '../shacl-validation-configuration';
import { isLegacyShaclValidationConfig } from './shacl-validation-legacy-migration';

/**
 * The deprecated key, relative to the `mentor` section.
 */
const OLD_KEY = 'shacl.validation';

/**
 * The new key, relative to the `mentor` section.
 */
const NEW_KEY = AUTHORING_PROFILES_SETTING.slice('mentor.'.length);

/**
 * The per-scope values of one key, as returned by `inspect`.
 */
type InspectResult<T> = { globalValue?: T; workspaceValue?: T; workspaceFolderValue?: T } | undefined;

/**
 * The configuration scopes to migrate, paired with a reader for their value.
 */
const SCOPES: ReadonlyArray<{
	target: vscode.ConfigurationTarget;
	valueOf: <T>(info: InspectResult<T>) => T | undefined;
}> = [
	{
		target: vscode.ConfigurationTarget.Global,
		valueOf: info => info?.globalValue,
	},
	{
		target: vscode.ConfigurationTarget.Workspace,
		valueOf: info => info?.workspaceValue,
	},
	{
		target: vscode.ConfigurationTarget.WorkspaceFolder,
		valueOf: info => info?.workspaceFolderValue,
	},
];

/**
 * Moves the SHACL validation profiles of `mentor.shacl.validation`
 * (`{ profiles }`) to `mentor.authoring.profiles`, which stores the bare
 * profile map.
 *
 * For each scope that still holds the old key, its profiles are merged into the
 * new key (a profile already stored under the new key wins on an id collision)
 * and the old key is cleared. A legacy `{ defaults, graphs }` value that
 * {@link ShaclValidationProfilesMigration} could not convert yet (no workspace
 * folder open) is left in place for a later run.
 *
 * Runs after the other `shacl.validation` migrations. Idempotent: scopes
 * without the old key are left untouched, so running it on every activation is
 * safe.
 */
export class AuthoringProfilesMigration implements ISettingsMigration {
	readonly id = 'authoring.profiles';

	readonly description = 'Move the SHACL validation profiles of `shacl.validation` to the authoring profiles setting `authoring.profiles`.';

	async migrate(): Promise<void> {
		const config = getConfig();
		const oldInfo = config.inspect<ShaclValidationSettings>(OLD_KEY);
		const newInfo = config.inspect<AuthoringProfiles>(NEW_KEY);

		if (!oldInfo) {
			return;
		}

		for (const scope of SCOPES) {
			const oldValue = scope.valueOf(oldInfo);

			if (oldValue === undefined || isLegacyShaclValidationConfig(oldValue)) {
				continue;
			}

			const oldProfiles = oldValue.profiles ?? {};

			if (Object.keys(oldProfiles).length > 0) {
				const merged = { ...oldProfiles, ...(scope.valueOf(newInfo) ?? {}) };

				await config.update(NEW_KEY, merged, scope.target);
			}

			await config.update(OLD_KEY, undefined, scope.target);
		}
	}
}
