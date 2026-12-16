import { describe, expect, it } from 'vitest';
import { RDF, Store, XSD, _RDF, _SKOS, _XSD } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { DocumentUsageService } from './document-usage-service';
import { DocumentUsageStatistics } from './document-usage-statistics';

const EX = 'http://example.org/';

const DOCUMENT_GRAPH = 'http://example.org/document';

const PREAMBLE = `@prefix ex: <${EX}> .\n@prefix rdf: <${_RDF}> .\n@prefix skos: <${_SKOS}> .\n@prefix xsd: <${_XSD}> .\n`;

/**
 * A store with a document of three concepts in a scheme, one of them without a definition, a
 * blank node, and a vocabulary in another graph whose statements the document does not assert.
 * @returns The store and the document.
 */
function createDocument(): { store: Store; context: { graphs: string[] } } {
	const store = new Store();

	store.loadTurtle(`${PREAMBLE}
		ex:Scheme a skos:ConceptScheme ; skos:prefLabel "Animals"@en .
		ex:Cat a skos:Concept ; skos:inScheme ex:Scheme ; skos:prefLabel "Cat"@en , "Katze"@de ; skos:definition "A small feline."@en ; skos:broader ex:Animal .
		ex:Dog a skos:Concept ; skos:inScheme ex:Scheme ; skos:prefLabel "Dog"@en ; skos:broader ex:Animal ; ex:legs 4 .
		ex:Animal a skos:Concept ; skos:inScheme ex:Scheme ; skos:prefLabel "Animal"@en ; skos:related [ a skos:Concept ; skos:prefLabel "Pet"@en ] .
	`, DOCUMENT_GRAPH, true);
	store.loadTurtle(`${PREAMBLE}
		skos:Concept a skos:ConceptScheme ; skos:prefLabel "Concept"@en .
	`, 'http://example.org/vocabulary', true);

	return { store, context: { graphs: [DOCUMENT_GRAPH] } };
}

/**
 * The statistics of the document of {@link createDocument}.
 * @returns The statistics.
 */
function getStatistics(): DocumentUsageStatistics {
	const { store, context } = createDocument();

	return new DocumentUsageService(store).getStatistics(context);
}

describe('DocumentUsageService', () => {
	it('counts the subjects of each type, blank nodes included, and not those of other graphs', () => {
		const statistics = getStatistics();

		expect(Object.fromEntries(statistics.getTypeCounts())).toEqual({ [`${_SKOS}ConceptScheme`]: 1, [`${_SKOS}Concept`]: 4 });
		expect(statistics.getSubjectCount([`${_SKOS}Concept`])).toBe(4);
		expect(statistics.getSubjectCount([`${_SKOS}Concept`, `${_SKOS}ConceptScheme`])).toBe(5);
		expect(statistics.getSubjectCount([`${_SKOS}Collection`])).toBe(0);
	});

	it('counts how many subjects of some types use a predicate, each subject once', () => {
		const statistics = getStatistics();
		const concepts = statistics.getPredicateCounts([`${_SKOS}Concept`]);

		expect(concepts.get(`${_SKOS}prefLabel`)).toBe(4);
		expect(concepts.get(`${_SKOS}inScheme`)).toBe(3);
		expect(concepts.get(`${_SKOS}definition`)).toBe(1);
		expect(statistics.getPredicateCounts([`${_SKOS}Concept`, `${_SKOS}ConceptScheme`]).get(`${_SKOS}prefLabel`)).toBe(5);
	});

	it('leaves out the subject the others are compared with, as the one a form edits, and counts only those of its kind', () => {
		const statistics = getStatistics();
		const cat = RdfDataFactory.namedNode(`${EX}Cat`);

		expect(statistics.getPredicateCounts([`${_SKOS}Concept`], cat).get(`${_SKOS}definition`)).toBeUndefined();
		expect(statistics.getPredicateCounts([`${_SKOS}Concept`], cat).get(`${_SKOS}prefLabel`)).toBe(2);
		expect(statistics.getSubjectCount([`${_SKOS}Concept`], cat)).toBe(2);
		expect(statistics.getSubjectCount([`${_SKOS}Concept`], RdfDataFactory.blankNode('other'))).toBe(1);
		expect(statistics.getPredicateCounts([`${_SKOS}Concept`], RdfDataFactory.blankNode('other')).get(`${_SKOS}inScheme`)).toBeUndefined();
	});

	it('counts the IRI values of a predicate, and the types the document gives its values', () => {
		const statistics = getStatistics();

		expect(Object.fromEntries(statistics.getValueCounts(`${_SKOS}inScheme`))).toEqual({ [`${EX}Scheme`]: 3 });
		expect(Object.fromEntries(statistics.getValueTypeCounts(`${_SKOS}broader`))).toEqual({ [`${_SKOS}Concept`]: 2 });
		expect(Object.fromEntries(statistics.getValueCounts(`${_SKOS}related`))).toEqual({});
		expect(Object.fromEntries(statistics.getValueTypeCounts(`${_SKOS}related`))).toEqual({ [`${_SKOS}Concept`]: 1 });
	});

	it('counts the datatypes and languages of literal values, by predicate and for the document', () => {
		const statistics = getStatistics();

		expect(Object.fromEntries(statistics.getLanguageCounts(`${_SKOS}prefLabel`))).toEqual({ en: 5, de: 1 });
		expect(Object.fromEntries(statistics.getLanguageCounts())).toEqual({ en: 6, de: 1 });
		expect(Object.fromEntries(statistics.getDatatypeCounts(`${EX}legs`))).toEqual({ [XSD.integer]: 1 });
		expect(Object.fromEntries(statistics.getDatatypeCounts(`${_SKOS}prefLabel`))).toEqual({ [RDF.langString]: 6 });
	});

	it('lists the resources the document describes by IRI and the predicates it uses', () => {
		const statistics = getStatistics();

		expect(statistics.getSubjects()).toEqual([`${EX}Scheme`, `${EX}Cat`, `${EX}Dog`, `${EX}Animal`]);
		expect(statistics.getPredicates()).toContain(`${EX}legs`);
	});

	it('reads the statistics of a document once until one of its graphs changes', () => {
		const { store, context } = createDocument();
		const service = new DocumentUsageService(store);
		const statistics = service.getStatistics(context);

		store.loadTurtle(`${PREAMBLE} ex:Other a skos:Concept .`, 'http://example.org/other', true);

		expect(service.getStatistics(context)).toBe(statistics);

		store.loadTurtle(`${PREAMBLE} ex:Bird a skos:Concept .`, DOCUMENT_GRAPH, true);

		expect(service.getStatistics(context)).not.toBe(statistics);
		expect(service.getStatistics(context).getSubjects()).toEqual([`${EX}Bird`]);
	});
});
