import { ClassExpressionTextRead } from '@src/services/editing/class-expression-text-reader';
import { FormEditorMessages, FormEditorWebviewMessage } from '../form-editor-messages';
import { ClassExpressionRequest, IClassExpressionService } from './class-expression-service.interface';
import { HostRequestChannel } from './host-request-channel';

/**
 * Implements the {@link IClassExpressionService} over the webview message channel: the host reads
 * the text by the names of the document and answers each request by its identifier.
 */
export class ClassExpressionService implements IClassExpressionService {
	private readonly _channel: HostRequestChannel;

	/**
	 * Create the service over the message channel.
	 * @param post Posts a message to the extension host.
	 */
	constructor(post: (message: FormEditorWebviewMessage) => void) {
		this._channel = new HostRequestChannel(post);
	}

	read(request: ClassExpressionRequest): Promise<ClassExpressionTextRead> {
		return this._channel.request<ClassExpressionTextRead>(requestId => ({ id: 'ReadClassExpressions', requestId, ...request }));
	}

	/**
	 * Take in a message from the host.
	 * @param message The message.
	 * @returns `true` if the message was one this service handles.
	 */
	accept(message: FormEditorMessages): boolean {
		if (message.id !== 'ClassExpressionsRead') {
			return false;
		}

		const { values, expressions, tokens, problems, completion } = message;

		this._channel.answer(message.requestId, { values, expressions, tokens, problems, completion });

		return true;
	}
}
