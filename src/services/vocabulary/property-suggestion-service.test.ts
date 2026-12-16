import { describe, expect, it } from 'vitest';
import { Store, _OWL, _RDF, _RDFS, _SH, _XSD } from '@faubulous/mentor-rdf';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getLocalPartAndQuery } from '@src/utilities/uri';
import { DocumentUsageService } from './document-usage-service';
import { PlaceholderRowData } from './placeholder-row-data';
import { PropertySchemaService } from './property-schema-service';
import { MAX_PLACEHOLDER_ROWS, PropertySuggestionService } from './property-suggestion-service';
import { TermRelevanceService } from './term-relevance-service';

const EX = 'http://example.org/';

const DOCUMENT_GRAPH = 'http://example.org/document';

const PREAMBLE = `@prefix ex: <${EX}> .\n@prefix owl: <${_OWL}> .\n@prefix rdf: <${_RDF}> .\n@prefix rdfs: <${_RDFS}> .\n@prefix sh: <${_SH}> .\n@prefix xsd: <${_XSD}> .\n`;

/**
 * The vocabulary: a shape of concepts with a required label in English, a definition, a scheme
 * and a status to choose from, in two groups; a restriction of terms; and a domain of concepts. Notes
 * have a remark and a caption of literals of no datatype.
 */
const VOCABULARY = `${PREAMBLE}
	ex:ConceptShape a sh:NodeShape ;
		sh:targetClass ex:Concept ;
		sh:property [ sh:path ex:definition ; sh:datatype xsd:string ; sh:group ex:Description ; sh:order 2 ] ;
		sh:property [ sh:path ex:prefLabel ; sh:minCount 1 ; sh:languageIn ( "en" ) ; sh:group ex:Description ; sh:order 1 ] ;
		sh:property [ sh:path ex:inScheme ; sh:class ex:Scheme ; sh:group ex:Placement ] ;
		sh:property [ sh:path ex:status ; sh:in ( ex:Draft ex:Final ex:Retired ex:Withdrawn ) ; sh:group ex:Placement ] ;
		sh:property [ sh:path ex:deprecatedNote ; sh:maxCount 0 ] .
	ex:Concept rdfs:subClassOf ex:Term , [ a owl:Restriction ; owl:onProperty ex:since ; owl:allValuesFrom xsd:date ] .
	ex:seeAlso rdfs:domain ex:Concept .
	ex:Scheme rdfs:label "Scheme" .
	ex:NoteShape a sh:NodeShape ;
		sh:targetClass ex:Note ;
		sh:property [ sh:path ex:remark ; sh:nodeKind sh:Literal ] .
	ex:Note rdfs:subClassOf [ a owl:Restriction ; owl:onProperty ex:caption ; owl:allValuesFrom rdfs:Literal ] .
`;

/**
 * The document: concepts most of which have a note in English and a source, blank concepts
 * written otherwise, one concept with a definition already, and the new concept.
 */
const DOCUMENT = `${PREAMBLE}
	ex:Animal a ex:Concept ; ex:prefLabel "Animal"@en ; ex:note "Top"@en ; ex:source ex:Book .
	ex:Cat a ex:Concept ; ex:prefLabel "Cat"@en ; ex:note "Small"@en ; ex:source ex:Book .
	ex:Dog a ex:Concept ; ex:prefLabel "Dog"@en ; ex:note "Loyal"@en ; ex:rare "1" ;
		ex:related [ a ex:Concept ; ex:part ex:Cat ] , [ a ex:Concept ; ex:part ex:Animal ] , [ a ex:Concept ] .
	ex:Book a ex:Publication .
	ex:New a ex:Concept ; ex:definition "A new one" .
`;

/**
 * Get the placeholder rows of a resource of the document.
 * @param subject The local name of the resource.
 * @param types The local names of its types.
 * @returns The rows.
 */
function getRows(subject = 'New', types = ['Concept', 'Term']): PlaceholderRowData[] {
	const store = new Store();

	store.loadTurtle(VOCABULARY, 'http://example.org/vocabulary', true);
	store.loadTurtle(DOCUMENT, DOCUMENT_GRAPH, true);

	const schema = new PropertySchemaService(store);
	const usage = new DocumentUsageService(store);
	const service = new PropertySuggestionService(store, schema, new TermRelevanceService(store, schema, usage), usage);
	const context = { graphs: [DOCUMENT_GRAPH], getResourceLabel: (iri: string) => ({ value: iri === `${EX}Scheme` ? 'Scheme' : getLocalPartAndQuery(iri), language: undefined }) } as unknown as IDocumentContext;

	return service.getPlaceholderRows(RdfDataFactory.namedNode(`${EX}${subject}`), types.map(type => `${EX}${type}`), context);
}

describe('PropertySuggestionService', () => {
	it('offers the required predicate first, then the others of the shapes and restrictions by group and order, then those most others have', () => {
		expect(getRows().map(row => row.label)).toEqual(['prefLabel', 'inScheme', 'status', 'since', 'note', 'source']);
	});

	it('marks the required predicate, and tells the kind of the values with their language, class, choices or datatype', () => {
		expect(getRows().slice(0, 4)).toEqual([
			{ predicate: `${EX}prefLabel`, label: 'prefLabel', required: true, hint: 'Text', valueType: 'literal', language: 'en', languageIn: ['en'] },
			{ predicate: `${EX}inScheme`, label: 'inScheme', required: false, hint: 'Scheme', valueType: 'resource' },
			{ predicate: `${EX}status`, label: 'status', required: false, hint: 'Draft, Final, Retired, …', valueType: 'resource' },
			{ predicate: `${EX}since`, label: 'since', required: false, hint: 'date', valueType: 'literal', datatype: `${_XSD}date` }
		]);
	});

	it('hints at the values of a predicate the schema does not name by how the document writes them', () => {
		const rows = getRows();

		expect(rows.find(row => row.label === 'note')).toEqual({ predicate: `${EX}note`, label: 'note', required: false, hint: 'Text', valueType: 'literal', language: 'en' });
		expect(rows.find(row => row.label === 'source')).toEqual({ predicate: `${EX}source`, label: 'source', required: false, hint: 'Publication', valueType: 'resource' });
	});

	it('hints at text for literals of no datatype, and for those of any datatype', () => {
		expect(getRows('New', ['Note']).map(row => [row.label, row.hint, row.valueType])).toEqual([
			['remark', 'Text', 'literal'],
			['caption', 'Text', 'literal']
		]);
	});

	it('compares a named resource with the other named resources of its types only, not with blank nodes of them', () => {
		expect(getRows().map(row => row.label)).toContain('note');
	});

	it('leaves out what the resource has, what a domain alone names, what no value is allowed of and what few others have', () => {
		const predicates = getRows().map(row => row.label);

		expect(predicates).not.toContain('definition');
		expect(predicates).not.toContain('seeAlso');
		expect(predicates).not.toContain('deprecatedNote');
		expect(predicates).not.toContain('rare');
		expect(predicates).not.toContain('type');
	});

	it('offers no more than the most rows', () => {
		expect(getRows().length).toBeLessThanOrEqual(MAX_PLACEHOLDER_ROWS);
	});

	it('offers nothing for a resource without a type', () => {
		expect(getRows('New', [])).toEqual([]);
	});
});
