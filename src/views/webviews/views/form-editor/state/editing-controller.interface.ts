import { NamedNode } from '@rdfjs/types';
import { CreatedResources } from './created-resources';
import { EditWriter } from './edit-writer';
import { ResourceDraft } from './resource-draft';

/**
 * What the editable rows need from whoever hosts them: a way to write. The form editor implements
 * it over the webview message channel; a host without write-back provides none, and the form is
 * read-only.
 */
export interface IEditingController {
	/**
	 * The resources the form created while it is open, whose cards offer placeholder rows.
	 */
	readonly createdResources: CreatedResources;

	/**
	 * Ask for a writer to be written once it can be. Writes go out one at a time and in the order
	 * asked for, each built when it is sent, from data of the version it is sent against.
	 * @param writer The writer.
	 */
	requestWrite(writer: EditWriter): void;

	/**
	 * Send the writes whose data has become current since they were asked for.
	 */
	flush(): void;

	/**
	 * Keep a resource the form shows as a card before the document describes it: the first write
	 * of its types describes it, where it goes, and ends the draft.
	 * @param draft The draft.
	 * @returns Gives the draft up, where it is not written yet.
	 */
	addResourceDraft(draft: ResourceDraft): () => void;

	/**
	 * Indicate whether a resource is a draft the document does not describe yet, nor is being
	 * described by a write on its way.
	 * @param subject The resource.
	 * @returns `true` while it is.
	 */
	isResourceDraft(subject: NamedNode): boolean;
}
