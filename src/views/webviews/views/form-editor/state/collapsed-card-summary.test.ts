import { describe, expect, it } from 'vitest';
import { RDFS } from '@faubulous/mentor-rdf';
import { createIriView, createLiteralView, createProperty, createTestCardBody } from '@src/utilities/mocks/statement-fixtures';
import { getCollapsedCardSummary } from './collapsed-card-summary';

describe('getCollapsedCardSummary', () => {
	it('names the types, then each property of resources by its name and its values, leaving out literals, types, labels and inferred values', () => {
		const cardBody = createTestCardBody([
			createProperty('rdf:type', [createIriView('owl:Class', 'Class')]),
			createProperty('rdfs:label', [createLiteralView('Tree')]),
			createProperty('rdfs:comment', [createLiteralView('A plant')]),
			createProperty('rdfs:subClassOf', [createIriView('ex:Plant', 'Plant'), { ...createIriView('ex:Thing', 'Thing'), inferred: true }]),
			createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B')])
		]);

		expect(getCollapsedCardSummary(['Class'], cardBody, [RDFS.label])).toBe('Class · rdfs:subClassOf Plant · rdfs:seeAlso A, B');
	});

	it('names the types alone while the statements are not known, and nothing for a resource of no type', () => {
		expect(getCollapsedCardSummary(['Class', 'Plant'], undefined, [])).toBe('Class, Plant');
		expect(getCollapsedCardSummary([], undefined, [])).toBe('');
	});
});
