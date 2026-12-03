import { StatementValue } from '@src/services/editing/statement-value';
import { FormEditorMessages, FormEditorWebviewMessage } from '../form-editor-messages';
import { HostRequestChannel } from './host-request-channel';
import { IValueClipboardService } from './value-clipboard-service.interface';

/**
 * Implements the {@link IValueClipboardService} over the webview message channel: the host writes
 * the values to the clipboard and reads pasted text as values.
 */
export class ValueClipboardService implements IValueClipboardService {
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

	/**
	 * Take in a message from the host.
	 * @param message The message.
	 * @returns `true` if the message was one this service handles.
	 */
	accept(message: FormEditorMessages): boolean {
		if (message.id === 'PastedValues') {
			this._channel.answer(message.requestId, message.values);

			return true;
		}

		return false;
	}
}
