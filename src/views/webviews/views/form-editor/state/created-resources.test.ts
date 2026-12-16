import { describe, expect, it } from 'vitest';
import { RDFS } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { CreatedResources } from './created-resources';

const RESOURCE = RdfDataFactory.namedNode('http://example.org/New');

describe('CreatedResources', () => {
	it('knows a resource the form created until it is forgotten, by its term rather than the object', () => {
		const created = new CreatedResources();

		created.add(RESOURCE);

		expect(created.has(RdfDataFactory.namedNode(RESOURCE.value))).toBe(true);
		expect(created.has(RdfDataFactory.blankNode('New'))).toBe(false);

		created.forget(RESOURCE);

		expect(created.has(RESOURCE)).toBe(false);
	});

	it('keeps the placeholder rows dismissed on the card of a created resource, and forgets them with it', () => {
		const created = new CreatedResources();

		created.add(RESOURCE);
		created.dismiss(RESOURCE, RDFS.comment);

		expect(created.isDismissed(RESOURCE, RDFS.comment)).toBe(true);
		expect(created.isDismissed(RESOURCE, RDFS.label)).toBe(false);

		created.add(RESOURCE);

		expect(created.isDismissed(RESOURCE, RDFS.comment)).toBe(true);

		created.forget(RESOURCE);
		created.add(RESOURCE);

		expect(created.isDismissed(RESOURCE, RDFS.comment)).toBe(false);
	});

	it('keeps the slots of the placeholder rows of a created resource in the order first offered, and forgets them with it', () => {
		const created = new CreatedResources();

		created.addSlots(RESOURCE, [RDFS.comment]);

		expect(created.getSlots(RESOURCE)).toEqual([]);

		created.add(RESOURCE);
		created.addSlots(RESOURCE, [RDFS.comment, RDFS.label]);
		created.addSlots(RESOURCE, [RDFS.seeAlso, RDFS.comment]);

		expect(created.getSlots(RESOURCE)).toEqual([RDFS.comment, RDFS.label, RDFS.seeAlso]);

		created.forget(RESOURCE);
		created.add(RESOURCE);

		expect(created.getSlots(RESOURCE)).toEqual([]);
	});
});
