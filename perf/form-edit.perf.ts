import { describe, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { CorpusGenerator } from './corpus-generator';
import { FormEditTimer } from './form-edit-timer';

/**
 * The documents to edit: the Turtle files listed in `PERF_FORM_EDIT_FILES`, separated by commas,
 * or a generated ontology of `PERF_LARGE_CLASSES` classes.
 * @returns The name and the text of each document.
 */
function loadDocuments(): { name: string; text: string }[] {
	const files = (process.env.PERF_FORM_EDIT_FILES ?? '').split(',').filter(Boolean);

	if (files.length > 0) {
		return files.map(file => ({ name: path.basename(file), text: fs.readFileSync(file, 'utf8') }));
	}

	const classCount = Number.parseInt(process.env.PERF_LARGE_CLASSES ?? '', 10);

	return [{ name: 'generated.ttl', text: new CorpusGenerator(42).generateOntologyTurtle(Number.isFinite(classCount) ? classCount : 10000) }];
}

describe('FormEdit', () => {
	const timer = new FormEditTimer(Number.parseInt(process.env.PERF_FORM_EDITS ?? '', 10) || 5);

	for (const document of loadDocuments()) {
		it(`times the edits of ${document.name} until they are confirmed and until the document is idle`, async () => {
			timer.printResults(await timer.measure(document.name, document.text));
		});
	}
});
