import { describe, expect, it } from 'vitest';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { FormEditorWebviewMessage } from '../form-editor-messages';
import { ValueClipboardService } from './value-clipboard-service';

/**
 * Create a service recording the messages it posts.
 * @returns The service and the posted messages.
 */
function createService(): { service: ValueClipboardService; posted: FormEditorWebviewMessage[] } {
	const posted: FormEditorWebviewMessage[] = [];

	return { service: new ValueClipboardService(message => posted.push(message)), posted };
}

describe('ValueClipboardService', () => {
	it('asks the host to put values on the clipboard by their anchors in a version', () => {
		const { service, posted } = createService();

		service.copy([{ kind: 'copy', anchor: 12 }], 3);

		expect(posted).toEqual([{ id: 'CopyValues', version: 3, values: [{ kind: 'copy', anchor: 12 }] }]);
	});

	it('asks the host to read pasted text and answers by the identifier of the request', async () => {
		const { service, posted } = createService();
		const values = service.readPasted('ex:a');
		const term = RdfDataFactory.namedNode('http://example.org/a');

		expect(posted).toEqual([{ id: 'ReadPastedValues', requestId: 1, text: 'ex:a' }]);
		expect(service.accept({ id: 'TermSearchResult', requestId: 1, options: [] })).toBe(false);
		expect(service.accept({ id: 'PastedValues', requestId: 1, values: [{ kind: 'term', term }] })).toBe(true);
		expect(await values).toEqual([{ kind: 'term', term }]);
	});
});
