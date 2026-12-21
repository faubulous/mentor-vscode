import { container } from 'tsyringe';
import { RepositoryConfigurationEditor } from '@src/services/core/configuration/repository-configuration-editor';
import { RepositoryConfigurationService } from '@src/services/core/configuration/repository-configuration-service';
import { ServiceToken } from '@src/services/tokens';

/**
 * Adds an exclusion or a suppression to `.mentor/config.json` as one undoable edit, creating the
 * file when it is missing, and shows it. Run by the quick fixes on validation results.
 */
export const addValidationConfigurationEntry = {
	id: 'mentor.command.addValidationConfigurationEntry',
	handler: async (section: 'exclusions' | 'suppressions', entry: object) => {
		const service = container.resolve<RepositoryConfigurationService>(ServiceToken.RepositoryConfigurationService);

		await new RepositoryConfigurationEditor(service).addValidationEntry(section, entry);
	}
};
