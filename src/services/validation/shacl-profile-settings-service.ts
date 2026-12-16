import { ScopeKey } from '@src/utilities/config-scope';
import { getConfig, toConfigurationTarget } from '@src/utilities/vscode/config';
import {
	AUTHORING_PROFILES_KEY,
	AUTHORING_PROFILES_SECTION,
	AuthoringProfiles,
	ShaclValidationProfile,
	ShaclValidationSettings,
} from './shacl-validation-configuration';

/**
 * The single owner of reading, merging and mutating the per-scope authoring
 * profiles (`mentor.authoring.profiles`) on the extension host. Profiles can
 * live in either the user or the workspace scope, with the workspace definition
 * shadowing a user definition of the same id in the merged runtime view —
 * mirroring how SPARQL stores and connections are resolved.
 *
 * The setting stores the bare profile map; this service exposes it as a
 * {@link ShaclValidationSettings} object (`{ profiles }`), which the profile
 * matching functions work on.
 */
export class ShaclProfileSettingsService {
	/**
	 * Inspects the raw per-scope values of the authoring profiles setting and
	 * wraps each one as a settings object.
	 */
	private _inspect(): { globalValue?: ShaclValidationSettings; workspaceValue?: ShaclValidationSettings } | undefined {
		const info = getConfig(AUTHORING_PROFILES_SECTION).inspect<AuthoringProfiles>(AUTHORING_PROFILES_KEY);

		if (!info) {
			return undefined;
		}

		return {
			globalValue: this._toSettings(info.globalValue),
			workspaceValue: this._toSettings(info.workspaceValue),
		};
	}

	/**
	 * Wraps a stored profile map as a settings object; undefined stays undefined.
	 */
	private _toSettings(profiles: AuthoringProfiles | undefined): ShaclValidationSettings | undefined {
		return profiles === undefined ? undefined : { profiles };
	}

	/**
	 * Returns the settings object persisted at the given scope, or an empty
	 * object when the scope holds no value.
	 */
	getSettings(scope: ScopeKey): ShaclValidationSettings {
		const info = this._inspect();

		return (scope === 'workspace' ? info?.workspaceValue : info?.globalValue) ?? {};
	}

	/**
	 * Returns the merged runtime view of the settings across the user and
	 * workspace scopes (workspace overrides user on a profile id conflict).
	 * Built-in presets are defined in code and instantiated into ordinary
	 * profiles, so the manifest default carries no profiles — only the two
	 * user-editable scopes contribute.
	 */
	getMergedSettings(): ShaclValidationSettings {
		const info = this._inspect();

		if (!info) {
			return { profiles: getConfig(AUTHORING_PROFILES_SECTION).get<AuthoringProfiles>(AUTHORING_PROFILES_KEY, {}) };
		}

		const scopes = [info.globalValue, info.workspaceValue];

		return {
			profiles: Object.assign({}, ...scopes.map(s => s?.profiles ?? {})),
		};
	}

	/**
	 * Returns the profiles record persisted at the given scope.
	 */
	getProfiles(scope: ScopeKey): Record<string, ShaclValidationProfile> {
		return this.getSettings(scope).profiles ?? {};
	}

	/**
	 * Returns the scope a profile id is stored in. A workspace definition
	 * shadows a user definition of the same id in the merged view, so the
	 * workspace scope wins on a collision.
	 */
	getProfileScope(id: string): ScopeKey {
		return this.getProfiles('workspace')[id] ? 'workspace' : 'user';
	}

	/**
	 * Finds a profile by id across both scopes, workspace first (matching the
	 * runtime merge precedence). Returns undefined when the id is not stored in
	 * either scope.
	 */
	findProfile(id: string): { scope: ScopeKey; profile: ShaclValidationProfile } | undefined {
		for (const scope of ['workspace', 'user'] as ScopeKey[]) {
			const profile = this.getProfiles(scope)[id];

			if (profile) {
				return { scope, profile };
			}
		}

		return undefined;
	}

	/**
	 * Persists a settings object at the given scope. A scope left without
	 * profiles is cleared.
	 */
	async writeSettings(scope: ScopeKey, settings: ShaclValidationSettings): Promise<void> {
		const profiles = settings.profiles && Object.keys(settings.profiles).length > 0 ? settings.profiles : undefined;

		await getConfig(AUTHORING_PROFILES_SECTION).update(AUTHORING_PROFILES_KEY, profiles, toConfigurationTarget(scope));
	}

	/**
	 * Mutates one scope's profiles record and persists the result. Re-reads the
	 * settings right before writing to minimize clobbering concurrent edits from
	 * the settings webview. A record left empty by the mutation is removed from
	 * the persisted value entirely.
	 */
	async mutateProfiles(scope: ScopeKey, mutate: (profiles: Record<string, ShaclValidationProfile>) => void): Promise<void> {
		const current = this.getSettings(scope);
		const profiles = { ...(current.profiles ?? {}) };

		mutate(profiles);

		const next: ShaclValidationSettings = { ...current };

		if (Object.keys(profiles).length > 0) {
			next.profiles = profiles;
		} else {
			delete next.profiles;
		}

		await this.writeSettings(scope, next);
	}

	/**
	 * Applies an update to every scope that holds a stored settings value: the
	 * callback receives the scope's settings and returns the replacement, or
	 * `undefined` to leave that scope unchanged. Used by rename migration,
	 * delete pruning and shape-version reconciliation, which must cover profiles
	 * regardless of the scope they live in.
	 *
	 * Note that include/exclude entries are workspace-relative, so applying a
	 * rename or deletion to a user-scope profile is only meaningful for the
	 * workspace the event originated in; entries scoped to other workspaces
	 * never match the renamed paths and remain untouched.
	 */
	async updateEachScope(
		update: (settings: ShaclValidationSettings, scope: ScopeKey) => ShaclValidationSettings | undefined
	): Promise<void> {
		const info = this._inspect();

		if (!info) {
			return;
		}

		const scopes: [ScopeKey, ShaclValidationSettings | undefined][] = [
			['user', info.globalValue],
			['workspace', info.workspaceValue],
		];

		for (const [scope, value] of scopes) {
			if (value === undefined) {
				continue;
			}

			const next = update(value, scope);

			if (next !== undefined) {
				await this.writeSettings(scope, next);
			}
		}
	}
}
