import { describe, expect, it } from 'vitest';
import { RDF } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { PredicateData, ResourceCardData, ResourceCardHeaderData, TermData } from './resource-card-data';
import { ResourceTooltipMarkdown } from './resource-tooltip-markdown';

const EX = 'http://example.org/';

/**
 * The data of a term as a card shows it.
 * @param term The term.
 * @param overrides Other fields of the data.
 * @returns The data.
 */
function termData(term: TermData['term'], overrides: Partial<TermData> = {}): TermData {
	return { term, editable: false, ...overrides };
}

/**
 * A property of a card body.
 * @param predicate The IRI of the predicate.
 * @param label The label of the predicate.
 * @param values The values.
 * @returns The property.
 */
function property(predicate: string, label: string, values: TermData[]): PredicateData {
	return { predicate: termData(RdfDataFactory.namedNode(predicate), { label }), values };
}

/**
 * The card of the oak, with the given header fields and properties.
 * @param header Fields of the header.
 * @param predicates The properties of the body.
 * @returns The card.
 */
function card(header: Partial<ResourceCardHeaderData> = {}, predicates: PredicateData[] = []): ResourceCardData {
	const subject = RdfDataFactory.namedNode(`${EX}Oak`);

	return {
		cardHeader: { subject, label: 'Oak', hasLabel: true, iconName: 'mentor-rdf-individual', types: createTypePills('Tree'), usageCount: 3, ...header },
		cardBody: { subject, predicates }
	};
}

describe('ResourceTooltipMarkdown', () => {
	const markdown = new ResourceTooltipMarkdown({});

	it('shows the types and the usage count above the label, the description, and the IRI below a rule', () => {
		expect(markdown.render(card({ types: createTypePills('Tree', 'Plant'), description: 'A tree of the genus Quercus.' }))).toBe(
			'_Tree, Plant · 3 usages_\n\n---\n\n**Oak**\n\nA tree of the genus Quercus\\.\n\n---\n\n`http://example.org/Oak`'
		);
	});

	it('escapes the text of the store and writes the identifier of a blank node', () => {
		const subject = RdfDataFactory.blankNode('b0');

		expect(markdown.render({ cardHeader: { subject, label: '*bold* [link](x)', hasLabel: true, iconName: '', usageCount: 1 }, cardBody: { subject, predicates: [] } })).toBe(
			'_1 usage_\n\n---\n\n**\\*bold\\* \\[link\\]\\(x\\)**\n\n---\n\n`_:b0`'
		);
	});

	it('shows the label and the identifier of a resource the store does not know', () => {
		expect(markdown.renderUnknown(RdfDataFactory.namedNode(`${EX}Unknown`), 'Unknown')).toBe('**Unknown**\n\n---\n\n`http://example.org/Unknown`');
	});

	it('links the types and the IRI to their definitions', () => {
		const linked = new ResourceTooltipMarkdown({ linkOf: resource => `go:${resource.value}` });
		const predicates = [property(RDF.type, 'type', [termData(RdfDataFactory.namedNode(`${EX}Tree`), { label: 'Tree' })])];

		expect(linked.render(card({ description: 'An oak.' }, predicates))).toBe(
			'_[Tree](go:http://example.org/Tree) · 3 usages_\n\n---\n\n**Oak**\n\nAn oak\\.\n\n---\n\n' +
			'[http://example\\.org/Oak](go:http://example.org/Oak)'
		);
	});

	it('shows the types asserted only, not those the reasoner inferred', () => {
		const predicates = [
			property(RDF.type, 'type', [termData(RdfDataFactory.namedNode(`${EX}Tree`), { label: 'Tree' }), termData(RdfDataFactory.namedNode(`${EX}Plant`), { label: 'Plant', inferred: true })])
		];

		expect(markdown.render(card({ inferredTypes: createTypePills('Named individual') }, predicates))).toBe(
			'_Tree · 3 usages_\n\n---\n\n**Oak**\n\n---\n\n`http://example.org/Oak`'
		);
	});

	it('links a blank node by its identifier', () => {
		const linked = new ResourceTooltipMarkdown({ linkOf: resource => `go:${resource.value}` });

		expect(linked.renderUnknown(RdfDataFactory.blankNode('b0'), 'b0')).toBe('**b0**\n\n---\n\n[\\_:b0](go:b0)');
	});
});
