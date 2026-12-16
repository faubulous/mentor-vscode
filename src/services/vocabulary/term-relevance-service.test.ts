import { describe, expect, it } from 'vitest';
import { RDF, Store, XSD, _OWL, _RDF, _RDFS, _SH, _XSD } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { DocumentUsageService } from './document-usage-service';
import { PropertySchemaService } from './property-schema-service';
import { TermRelevanceLookup, TermRelevanceService } from './term-relevance-service';
import { TermSearchStatement, TermSearchTargetType } from './term-search';

const EX = 'http://example.org/';

const DOCUMENT_GRAPH = 'http://example.org/document';

/**
 * The resource being edited.
 */
const DRAFT = RdfDataFactory.namedNode(`${EX}Draft1`);

const PREAMBLE = `@prefix ex: <${EX}> .\n@prefix owl: <${_OWL}> .\n@prefix rdf: <${_RDF}> .\n@prefix rdfs: <${_RDFS}> .\n@prefix sh: <${_SH}> .\n@prefix xsd: <${_XSD}> .\n`;

/**
 * The service over a store with a shape of concepts, a domain of another class, and a document of
 * concepts with a draft that has a name and no status yet.
 * @returns The service.
 */
function createService(): TermRelevanceService {
	const store = new Store();

	store.loadTurtle(`${PREAMBLE}
		ex:ConceptShape a sh:NodeShape ;
			sh:targetClass ex:Concept ;
			sh:property [ sh:path ex:name ; sh:minCount 1 ; sh:maxCount 1 ; sh:datatype xsd:string ; sh:order 1 ] ;
			sh:property [ sh:path ex:status ; sh:minCount 1 ; sh:in ( ex:Draft ex:Final ) ] ;
			sh:property [ sh:path ex:broader ; sh:class ex:Concept ] .
		ex:Concept rdfs:subClassOf ex:Term .
		ex:size rdfs:domain ex:Shoe .
		ex:Shoe a owl:Class .
		ex:Final a ex:Status .
	`, 'http://example.org/vocabulary', true);
	store.loadTurtle(`${PREAMBLE}
		ex:Animal a ex:Concept ; ex:name "Animal" ; ex:status ex:Final ; ex:note "Top" .
		ex:Cat a ex:Concept ; ex:name "Cat" ; ex:status ex:Final ; ex:broader ex:Animal ; ex:note "Small" ; ex:code "C"^^xsd:token .
		ex:Shelf a ex:Furniture ; ex:related ex:Animal .
		ex:Draft1 a ex:Concept ; ex:name "Draft" ; ex:remark "Mine" .
	`, DOCUMENT_GRAPH, true);

	const schema = new PropertySchemaService(store);

	return new TermRelevanceService(store, schema, new DocumentUsageService(store));
}

/**
 * The lookup of a search over the store of {@link createService}.
 * @param targetType The type of terms searched.
 * @param statement The statement the terms are picked for; the draft as its resource by default.
 * @param subjectTypes The types of the resource of the statement.
 * @returns The lookup, or `undefined` where the statement tells nothing.
 */
function createLookup(targetType: TermSearchTargetType, statement: TermSearchStatement = {}, subjectTypes = [`${EX}Concept`]): TermRelevanceLookup | undefined {
	return createService().createLookup(targetType, { subject: DRAFT, ...statement }, { graphs: [DOCUMENT_GRAPH] } as never, subjectTypes);
}

describe('TermRelevanceService', () => {
	describe('predicates', () => {
		it('requires a predicate the shape requires that the resource does not have, with its count', () => {
			expect(createLookup('predicate')!(`${EX}status`)).toEqual({ relevance: 'required', usageCount: 2, cardinality: { min: 1, max: undefined }, atMaximum: undefined, order: undefined });
		});

		it('ranks a predicate the resource has as many values of as allowed as general, and marks it', () => {
			expect(createLookup('predicate')!(`${EX}name`)).toMatchObject({ relevance: 'general', atMaximum: true, cardinality: { min: 1, max: 1 }, order: 1, usageCount: 2 });
		});

		it('expects the other predicates of the shape, and counts those other resources of the type use', () => {
			const lookup = createLookup('predicate')!;

			expect(lookup(`${EX}broader`)).toMatchObject({ relevance: 'expected', usageCount: 1 });
			expect(lookup(`${EX}note`)).toEqual({ relevance: 'used', usageCount: 2 });
		});

		it('counts no predicate the resource only uses itself', () => {
			expect(createLookup('predicate')!(`${EX}remark`)).toEqual({ relevance: 'general' });
		});

		it('counts the predicates of the resources whose types are subclasses of those of the resource', () => {
			expect(createLookup('predicate', {}, [`${EX}Term`])!(`${EX}note`)).toEqual({ relevance: 'used', usageCount: 2 });
		});

		it('ranks a predicate of another domain as other, and one nothing tells about as general', () => {
			const lookup = createLookup('predicate')!;

			expect(lookup(`${EX}size`)).toEqual({ relevance: 'other' });
			expect(lookup(`${EX}related`)).toEqual({ relevance: 'general' });
		});
	});

	describe('values', () => {
		it('expects the members of sh:in and the instances of the class the shape names, and counts the values in use', () => {
			const status = createLookup('resource', { predicate: `${EX}status` })!;
			const broader = createLookup('resource', { predicate: `${EX}broader` })!;

			expect(status(`${EX}Final`)).toEqual({ relevance: 'expected', usageCount: 2 });
			expect(status(`${EX}Draft`)).toEqual({ relevance: 'expected', usageCount: undefined });
			expect(broader(`${EX}Cat`)).toEqual({ relevance: 'expected', usageCount: undefined });
			expect(broader(`${EX}Shelf`)).toEqual({ relevance: 'other' });
			expect(broader(`${EX}Unknown`)).toEqual({ relevance: 'general' });
		});

		it('ranks the values the document uses with a predicate the schema does not name', () => {
			expect(createLookup('resource', { predicate: `${EX}related` })!(`${EX}Animal`)).toEqual({ relevance: 'used', usageCount: 1 });
		});

		it('counts no value only the resource itself has', () => {
			expect(createLookup('resource', { subject: RdfDataFactory.namedNode(`${EX}Shelf`), predicate: `${EX}related` })!(`${EX}Animal`)).toEqual({ relevance: 'general' });
		});

		it('tells nothing of values without a predicate', () => {
			expect(createLookup('resource', { predicate: undefined })).toBeUndefined();
		});
	});

	describe('classes', () => {
		it('expects the classes with a node shape for the type, and counts the types the document uses', () => {
			const lookup = createLookup('class', { predicate: RDF.type })!;

			expect(lookup(`${EX}Concept`)).toEqual({ relevance: 'expected', usageCount: 2 });
			expect(lookup(`${EX}Furniture`)).toEqual({ relevance: 'used', usageCount: 1 });
			expect(lookup(`${EX}Shoe`)).toEqual({ relevance: 'general' });
		});

		it('counts no type only the resource itself has', () => {
			expect(createLookup('class', { subject: RdfDataFactory.namedNode(`${EX}Shelf`), predicate: RDF.type })!(`${EX}Furniture`)).toEqual({ relevance: 'general' });
		});
	});

	describe('datatypes', () => {
		it('expects the datatypes of the shape, and counts those the document writes literals of the predicate with', () => {
			expect(createLookup('datatype', { predicate: `${EX}name` })!(XSD.string)).toEqual({ relevance: 'expected', usageCount: 2 });
			expect(createLookup('datatype', { predicate: `${EX}code` })!(XSD.token)).toEqual({ relevance: 'used', usageCount: 1 });
			expect(createLookup('datatype', { predicate: `${EX}code` })!(XSD.date)).toEqual({ relevance: 'general' });
		});
	});

	describe('predicate shares', () => {
		it('tells the share of the other resources of the types that have each predicate, without those of the resource', () => {
			const shares = createService().getPredicateShares(DRAFT, [`${EX}Term`], { graphs: [DOCUMENT_GRAPH] } as never);

			expect(Object.fromEntries(shares)).toEqual({ [`${_RDF}type`]: 1, [`${EX}name`]: 1, [`${EX}status`]: 1, [`${EX}note`]: 1, [`${EX}broader`]: 0.5, [`${EX}code`]: 0.5 });
		});

		it('tells no shares where the document has no other resource of the types', () => {
			expect(createService().getPredicateShares(DRAFT, [`${EX}Shoe`], { graphs: [DOCUMENT_GRAPH] } as never).size).toBe(0);
		});
	});
});
