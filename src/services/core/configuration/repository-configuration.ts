import { ValidationConfiguration } from './validation-configuration';

/**
 * The repository's configuration, read from `.mentor/config.json` at the workspace root. Only the
 * `validation` section is read for now; the `index` section is read once the index settings move
 * into the file.
 */
export interface RepositoryConfiguration {
	/**
	 * The validation section.
	 */
	readonly validation: ValidationConfiguration;
}

/**
 * The default for `validation.maxFileStatements`.
 */
export const DEFAULT_MAX_FILE_STATEMENTS = 50000;

/**
 * The configuration of a repository without a configuration file.
 */
export const EMPTY_REPOSITORY_CONFIGURATION: RepositoryConfiguration = {
	validation: {
		scopes: [],
		exclusions: [],
		suppressions: [],
		maxFileStatements: DEFAULT_MAX_FILE_STATEMENTS,
	},
};
