import { describe, expect, it } from 'vitest';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { FormEditorWebviewMessage } from '../form-editor-messages';
import { ClassExpressionService } from './class-expression-service';

describe('ClassExpressionService', () => {
	it('asks the host to read the text of a row and answers by the identifier of the request', async () => {
		const posted: FormEditorWebviewMessage[] = [];
		const service = new ClassExpressionService(message => posted.push(message));
		const subject = RdfDataFactory.namedNode('http://example.org/Pizza');
		const term = RdfDataFactory.namedNode('http://example.org/Food');
		const read = service.read({ subject, predicate: 'http://www.w3.org/2000/01/rdf-schema#subClassOf', kind: 'class', text: 'Food', caret: 4 });

		expect(posted).toEqual([{ id: 'ReadClassExpressions', requestId: 1, subject, predicate: 'http://www.w3.org/2000/01/rdf-schema#subClassOf', kind: 'class', text: 'Food', caret: 4 }]);
		expect(service.accept({ id: 'PastedValues', requestId: 1 })).toBe(false);
		expect(service.accept({ id: 'ClassExpressionsRead', requestId: 1, values: [{ kind: 'term', term }], tokens: [], problems: [] })).toBe(true);
		expect(await read).toEqual({ values: [{ kind: 'term', term }], tokens: [], problems: [], completion: undefined });
	});
});
