import { describe, expect, it } from 'vitest';
import { EditOperation } from '@src/services/editing/edit-operation';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { EditOutcome } from '../services/editing-host-service.interface';
import { NamedNode } from '@rdfjs/types';
import { EditWriter } from './edit-writer';
import { EditingController } from './editing-controller';
import { OperationWriter } from './operation-writer';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

const subject = RdfDataFactory.namedNode('http://example.org/s');

/**
 * The predicate of the types of a resource.
 */
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

/**
 * A writer that writes one operation of its predicate per request, recording how its edits end.
 */
class TestWriter implements EditWriter {
	readonly subject: NamedNode;

	card: NamedNode;

	version = 1;

	awaiting = false;

	sending = false;

	ready = true;

	writes = 0;

	readonly outcomes: EditOutcome[] = [];

	/**
	 * Create a writer.
	 * @param predicate The predicate its operations empty.
	 * @param onTake Called while it builds its edit.
	 */
	constructor(private readonly predicate: string, private readonly onTake?: () => void) {
		this.subject = RdfDataFactory.namedNode(predicate);
		this.card = this.subject;
	}

	get wantsToWrite(): boolean {
		return this.writes > 0;
	}

	get busy(): boolean {
		return this.wantsToWrite || this.sending || this.awaiting;
	}

	takeEdit(): EditOperation[] | undefined {
		this.writes--;
		this.sending = true;
		this.onTake?.();

		return [{ op: 'setValues', subject, predicate: this.predicate, values: [] }];
	}

	settle(outcome: EditOutcome): void {
		this.sending = false;
		this.awaiting = outcome.ok;
		this.outcomes.push(outcome);
	}

	/**
	 * Ask for a write.
	 * @returns The writer.
	 */
	wanting(): this {
		this.writes++;

		return this;
	}
}

/**
 * The predicates of the edits a host was handed, in order.
 */
function predicatesOf(submitted: { operations: EditOperation[] }[]): string[] {
	return submitted.map(edit => (edit.operations[0] as { predicate: string }).predicate);
}

describe('EditingController', () => {
	it('sends one edit at a time, in the order the writes were asked for, each from the version of its writer', async () => {
		const host = createEditingHostStub();
		const controller = new EditingController(host);
		const first = new TestWriter('p1');
		const second = new TestWriter('p2');

		controller.requestWrite(first.wanting());
		controller.requestWrite(second.wanting());

		expect(predicatesOf(host.submitted)).toEqual(['p1']);

		await host.settle();
		second.version = 2;
		controller.flush();

		expect(first.outcomes).toEqual([{ ok: true, version: 2 }]);
		expect(host.submitted.map(edit => edit.baseVersion)).toEqual([1, 2]);
		expect(predicatesOf(host.submitted)).toEqual(['p1', 'p2']);
	});

	it('builds no edit from data older than the version the last edit produced', async () => {
		const host = createEditingHostStub();
		const controller = new EditingController(host);
		const first = new TestWriter('p1');
		const second = new TestWriter('p2');

		controller.requestWrite(first.wanting());
		controller.requestWrite(second.wanting());
		await host.settle();

		expect(host.submitted).toHaveLength(1);

		second.version = 2;
		controller.flush();

		expect(host.submitted).toHaveLength(2);
	});

	it('passes over a writer that is not ready and sends it once it is', () => {
		const host = createEditingHostStub();
		const controller = new EditingController(host);
		const waiting = new TestWriter('p1');
		const other = new TestWriter('p2');

		waiting.ready = false;
		controller.requestWrite(waiting.wanting());
		controller.requestWrite(other.wanting());

		expect(predicatesOf(host.submitted)).toEqual(['p2']);
	});

	it('drops a writer once it has nothing left to write', async () => {
		const host = createEditingHostStub();
		const controller = new EditingController(host);
		const writer = new TestWriter('p1');

		controller.requestWrite(writer.wanting());
		await host.settle();
		writer.version = 2;
		controller.flush();

		expect(host.submitted).toHaveLength(1);
	});

	it('sends a write asked for while another writer builds its edit after that edit', async () => {
		const host = createEditingHostStub();
		const controller = new EditingController(host);
		const target = new TestWriter('p2');
		const merging = new TestWriter('p1', () => controller.requestWrite(target.wanting()));

		controller.requestWrite(merging.wanting());
		await host.settle();
		target.version = 2;
		controller.flush();

		expect(predicatesOf(host.submitted)).toEqual(['p1', 'p2']);
	});

	it('hands a refusal to its writer and goes on with the next write', async () => {
		const host = createEditingHostStub();
		const controller = new EditingController(host);
		const refused = new TestWriter('p1');
		const next = new TestWriter('p2');

		controller.requestWrite(refused.wanting());
		controller.requestWrite(next.wanting());
		await host.settle({ ok: false, problem: { kind: 'valueMoved' }, version: 1 });

		expect(refused.outcomes).toEqual([{ ok: false, problem: { kind: 'valueMoved' }, version: 1 }]);
		expect(predicatesOf(host.submitted)).toEqual(['p1', 'p2']);
	});

	it('tells which resources have writes that are not done, until their data arrived', async () => {
		const host = createEditingHostStub();
		const controller = new EditingController(host);
		const writer = new TestWriter('p1');
		const changes: (readonly string[])[] = [];

		controller.subscribe(() => changes.push([...controller.busyResourceKeys]));
		controller.requestWrite(writer.wanting());

		expect([...controller.busyResourceKeys]).toEqual(['p1']);

		await host.settle();

		expect([...controller.busyResourceKeys]).toEqual(['p1']);

		writer.awaiting = false;
		controller.flush();

		expect([...controller.busyResourceKeys]).toEqual([]);
		expect(changes).toEqual([['p1'], []]);
	});

	it('names the card a writer is shown in as busy, which for a nested blank node is the card holding it', () => {
		const controller = new EditingController(createEditingHostStub());
		const writer = new TestWriter('p1');

		writer.card = RdfDataFactory.namedNode('card');
		controller.requestWrite(writer.wanting());

		expect([...controller.busyResourceKeys]).toEqual(['card']);
	});

	describe('resource drafts', () => {
		const draftSubject = RdfDataFactory.namedNode('http://example.org/New');
		const before = RdfDataFactory.namedNode('http://example.org/Old');
		const typeOf = (type: string): EditOperation => ({ op: 'setValues', subject: draftSubject, predicate: RDF_TYPE, values: [{ kind: 'term', term: RdfDataFactory.namedNode(type) }] });

		it('describes a draft where it goes as its types are written, and keeps it a draft while the host refuses it', async () => {
			const host = createEditingHostStub();
			const controller = new EditingController(host);

			controller.addResourceDraft({ subject: draftSubject, position: { before, run: 1 } });
			controller.requestWrite(new OperationWriter(draftSubject, 1, [typeOf('http://example.org/C')]));

			expect(host.submitted[0].operations).toEqual([{ op: 'addResource', subject: draftSubject, types: [RdfDataFactory.namedNode('http://example.org/C')], before, run: 1 }]);
			expect(controller.isResourceDraft(draftSubject)).toBe(false);

			await host.settle({ ok: false, version: 1, problem: { kind: 'resourceTaken' } });

			expect(controller.isResourceDraft(draftSubject)).toBe(true);
		});

		it('takes a draft described as a resource the form created, unless the host refuses it', async () => {
			const host = createEditingHostStub();
			const controller = new EditingController(host);

			controller.addResourceDraft({ subject: draftSubject, position: {} });
			controller.requestWrite(new OperationWriter(draftSubject, 1, [typeOf('http://example.org/C')]));

			expect(controller.createdResources.has(draftSubject)).toBe(true);

			await host.settle({ ok: false, version: 1, problem: { kind: 'resourceTaken' } });

			expect(controller.createdResources.has(draftSubject)).toBe(false);
		});

		it('writes the edits of a resource as they are once its draft is given up', () => {
			const host = createEditingHostStub();
			const controller = new EditingController(host);
			const giveUp = controller.addResourceDraft({ subject: draftSubject, position: {} });

			giveUp();
			controller.requestWrite(new OperationWriter(draftSubject, 1, [typeOf('http://example.org/C')]));

			expect(host.submitted[0].operations).toEqual([typeOf('http://example.org/C')]);
			expect(controller.isResourceDraft(draftSubject)).toBe(false);
		});
	});
});
