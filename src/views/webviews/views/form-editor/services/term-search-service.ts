import { FormEditorMessages, FormEditorWebviewMessage } from '../form-editor-messages';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { PlaceholderRowData, PredicateRangeData, ResourceOptionData, TermSearchStatement, TermSearchTargetType } from '../form-editor-model';
import { HostRequestChannel } from './host-request-channel';
import { ITermSearchService } from './term-search-service.interface';

/**
 * Implements the {@link ITermSearchService} over the webview message channel: each request is sent
 * with an identifier of its own, which the host answers it by.
 */
export class TermSearchService implements ITermSearchService {
	private readonly _channel: HostRequestChannel;

	/**
	 * Create the service over the message channel.
	 * @param post Posts a message to the extension host.
	 */
	constructor(post: (message: FormEditorWebviewMessage) => void) {
		this._channel = new HostRequestChannel(post);
	}

	search(targetType: TermSearchTargetType, text: string, limit: number, statement?: TermSearchStatement, manchester?: boolean): Promise<ResourceOptionData[]> {
		return this._channel.request<ResourceOptionData[]>(requestId => ({ id: 'TermSearch', requestId, targetType, text, limit, statement, ...(manchester ? { manchester } : {}) }));
	}

	getWorkspaceLanguages(statement?: TermSearchStatement): Promise<string[]> {
		return this._channel.request<string[]>(requestId => ({ id: 'WorkspaceLanguagesRequest', requestId, statement }));
	}

	getPredicateRange(subject: NamedNode | BlankNode, predicate: string): Promise<PredicateRangeData | undefined> {
		return this._channel.request<PredicateRangeData | undefined>(requestId => ({ id: 'PredicateRangeRequest', requestId, subject, predicate }));
	}

	getPlaceholderRows(subject: NamedNode | BlankNode): Promise<PlaceholderRowData[]> {
		return this._channel.request<PlaceholderRowData[]>(requestId => ({ id: 'PlaceholderRowsRequest', requestId, subject }));
	}

	/**
	 * Take in a message from the host.
	 * @param message The message.
	 * @returns `true` if the message was one this service handles.
	 */
	accept(message: FormEditorMessages): boolean {
		switch (message.id) {
			case 'TermSearchResult':
				this._channel.answer(message.requestId, message.options);
				return true;
			case 'WorkspaceLanguagesResponse':
				this._channel.answer(message.requestId, message.languages);
				return true;
			case 'PredicateRangeResponse':
				this._channel.answer(message.requestId, message.range);
				return true;
			case 'PlaceholderRowsResponse':
				this._channel.answer(message.requestId, message.rows);
				return true;
			default:
				return false;
		}
	}
}
