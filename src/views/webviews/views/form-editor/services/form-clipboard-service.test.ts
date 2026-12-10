import { describe, expect, it } from 'vitest';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { FormEditorWebviewMessage } from '../form-editor-messages';
import { FormClipboardService } from './form-clipboard-service';

/**
 * Create a service recording the messages it posts.
 * @returns The service and the posted messages.
 */
function createService(): { service: FormClipboardService; posted: FormEditorWebviewMessage[] } {
	const posted: FormEditorWebviewMessage[] = [];

	return { service: new FormClipboardService(message => posted.push(message)), posted };
}

describe('FormClipboardService', () => {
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

	it('asks the host to copy a resource or a statement, and to read the clipboard and pasted properties', async () => {
		const { service, posted } = createService();
		const subject = RdfDataFactory.namedNode('http://example.org/s');

		service.copyResource(subject, true);
		service.copyStatement({ subject, predicate: 'http://example.org/p', values: [{ kind: 'copy', anchor: 4 }] }, 2);
		const text = service.readText();
		const properties = service.readPastedProperties('ex:s ex:p ex:a .');

		expect(posted).toEqual([
			{ id: 'CopyResource', resource: subject, cut: true },
			{ id: 'CopyStatement', version: 2, subject, predicate: 'http://example.org/p', values: [{ kind: 'copy', anchor: 4 }] },
			{ id: 'ReadClipboard', requestId: 1 },
			{ id: 'ReadPastedProperties', requestId: 2, text: 'ex:s ex:p ex:a .' }
		]);
		expect(service.accept({ id: 'ClipboardText', requestId: 1, text: 'ex:a' })).toBe(true);
		expect(service.accept({ id: 'PastedProperties', requestId: 2, properties: [] })).toBe(true);
		expect(await text).toBe('ex:a');
		expect(await properties).toEqual([]);
	});
});
