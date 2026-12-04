import { FormEditorWebviewMessage } from '../form-editor-messages';

/**
 * Sends requests to the extension host over the webview message channel and hands each answer to
 * the request it is for: every request is sent with an identifier of its own, which the host
 * answers it by.
 */
export class HostRequestChannel {
	private readonly _pending = new Map<number, (answer: unknown) => void>();

	private _nextRequestId = 1;

	/**
	 * Create the channel.
	 * @param _post Posts a message to the extension host.
	 */
	constructor(private readonly _post: (message: FormEditorWebviewMessage) => void) { }

	/**
	 * Send a request under an identifier of its own, and wait for the answer to it.
	 * @param messageOf Builds the request for its identifier.
	 * @returns The answer.
	 */
	request<T>(messageOf: (requestId: number) => FormEditorWebviewMessage): Promise<T> {
		const requestId = this._nextRequestId++;

		return new Promise(resolve => {
			this._pending.set(requestId, answer => resolve(answer as T));
			this._post(messageOf(requestId));
		});
	}

	/**
	 * Hand an answer to the request it is for.
	 * @param requestId The request.
	 * @param answer The answer.
	 */
	answer(requestId: number, answer: unknown): void {
		const resolve = this._pending.get(requestId);

		this._pending.delete(requestId);
		resolve?.(answer);
	}
}
