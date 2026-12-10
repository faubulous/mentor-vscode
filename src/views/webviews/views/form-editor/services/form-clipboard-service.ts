import { BlankNode, NamedNode } from '@rdfjs/types';
import { PastedProperty } from '@src/services/editing/statement-text-serializer';
import { StatementValue } from '@src/services/editing/statement-value';
import { FormEditorMessages, FormEditorWebviewMessage } from '../form-editor-messages';
import { HostRequestChannel } from './host-request-channel';
import { IFormClipboardService } from './form-clipboard-service.interface';

/**
 * Implements the {@link IFormClipboardService} over the webview message channel: the host writes
 * what the form copies to the clipboard and reads pasted text, and the text on the clipboard.
 */
export class FormClipboardService implements IFormClipboardService {
	private readonly _channel: HostRequestChannel;

	/**
	 * Create the service over the message channel.
	 * @param _post Posts a message to the extension host.
	 */
	constructor(private readonly _post: (message: FormEditorWebviewMessage) => void) {
		this._channel = new HostRequestChannel(_post);
	}

	copy(values: readonly StatementValue[], version: number): void {
		this._post({ id: 'CopyValues', version, values: [...values] });
	}

	readPasted(text: string): Promise<StatementValue[] | undefined> {
		return this._channel.request<StatementValue[] | undefined>(requestId => ({ id: 'ReadPastedValues', requestId, text }));
	}

	copyResource(resource: NamedNode | BlankNode, cut: boolean): void {
		this._post({ id: 'CopyResource', resource, cut });
	}

	copyStatement(statement: { subject: NamedNode | BlankNode; predicate: string; values: readonly StatementValue[] }, version: number): void {
		this._post({ id: 'CopyStatement', version, subject: statement.subject, predicate: statement.predicate, values: [...statement.values] });
	}

	readPastedProperties(text: string): Promise<PastedProperty[] | undefined> {
		return this._channel.request<PastedProperty[] | undefined>(requestId => ({ id: 'ReadPastedProperties', requestId, text }));
	}

	readText(): Promise<string> {
		return this._channel.request<string>(requestId => ({ id: 'ReadClipboard', requestId }));
	}

	/**
	 * Take in a message from the host.
	 * @param message The message.
	 * @returns `true` if the message was one this service handles.
	 */
	accept(message: FormEditorMessages): boolean {
		switch (message.id) {
			case 'PastedValues':
				this._channel.answer(message.requestId, message.values);
				return true;
			case 'PastedProperties':
				this._channel.answer(message.requestId, message.properties);
				return true;
			case 'ClipboardText':
				this._channel.answer(message.requestId, message.text);
				return true;
			default:
				return false;
		}
	}
}
