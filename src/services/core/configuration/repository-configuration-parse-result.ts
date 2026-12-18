import { ConfigurationProblem } from './configuration-problem';
import { RepositoryConfiguration } from './repository-configuration';

/**
 * The result of parsing the repository configuration file.
 */
export interface RepositoryConfigurationParseResult {
	/**
	 * The configuration, without the entries that have problems; `undefined` when the file as a
	 * whole is invalid (a JSON syntax error or a section of the wrong type).
	 */
	readonly configuration?: RepositoryConfiguration;

	/**
	 * The problems: of the whole file when there is no configuration, else of single entries,
	 * which are left out.
	 */
	readonly problems: readonly ConfigurationProblem[];
}
