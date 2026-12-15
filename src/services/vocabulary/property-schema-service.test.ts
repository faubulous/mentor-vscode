import { describe, expect, it } from 'vitest';
import { RDF, Store, XSD, _OWL, _RDF, _RDFS, _SH, _XSD } from '@faubulous/mentor-rdf';
import { PropertySchema } from './property-schema';
import { PropertySchemaService } from './property-schema-service';

const V = 'http://example.org/vocabulary#';

const SCHEMA = 'https://schema.org/';

const PREAMBLE = `@prefix v: <${V}> .\n@prefix owl: <${_OWL}> .\n@prefix rdf: <${_RDF}> .\n@prefix rdfs: <${_RDFS}> .\n@prefix xsd: <${_XSD}> .\n@prefix sh: <${_SH}> .\n@prefix schema: <${SCHEMA}> .\n`;

/**
 * A store with a vocabulary of concepts: shapes of the concept and of its superclass, a shape
 * named with `sh:node`, OWL restrictions, and predicates with domains, spread over graphs.
 * @returns The store.
 */
function createStore(): Store {
	const store = new Store();

	store.loadTurtle(`${PREAMBLE}
		v:Concept rdfs:subClassOf v:Thing ,
			[ a owl:Restriction ; owl:onProperty v:inScheme ; owl:someValuesFrom v:Scheme ] ,
			[ a owl:Restriction ; owl:onProperty v:prefLabel ; owl:maxCardinality 2 ] ;
			owl:equivalentClass [ owl:intersectionOf ( v:Thing [ owl:onProperty v:code ; owl:allValuesFrom xsd:token ; owl:cardinality 1 ] ) ] .
		v:altLabel rdfs:domain v:Thing ; rdfs:range rdf:langString .
		v:seeAlso rdfs:domain owl:Thing .
		v:topic schema:domainIncludes v:Concept ; schema:rangeIncludes schema:Text .
		v:broader rdfs:range v:Thing .
	`, 'http://example.org/vocabulary', true);
	store.loadTurtle(`${PREAMBLE}
		v:ThingShape a sh:NodeShape ;
			sh:targetClass v:Thing ;
			sh:property [ sh:path v:prefLabel ; sh:minCount 1 ; sh:maxCount 1 ; sh:order 1 ; sh:group v:Labels ;
				sh:name "Preferred label" ; sh:datatype rdf:langString ; sh:languageIn ( "en" "de" ) ] .
		v:ConceptShape a sh:NodeShape ;
			sh:targetClass v:Concept ;
			sh:node v:NotedShape ;
			sh:property [ sh:path v:status ; sh:in ( v:Draft v:Final ) ] ;
			sh:property [ sh:path v:broader ; sh:class v:Concept ; sh:order 3 ] ;
			sh:property [ sh:path v:inactive ; sh:datatype xsd:string ; sh:deactivated true ] .
		v:NotedShape a sh:NodeShape ;
			sh:property [ sh:path v:note ; sh:order 2 ; sh:or ( [ sh:datatype xsd:string ] [ sh:class v:Document ] ) ] .
	`, 'http://example.org/shapes', true);

	return store;
}

/**
 * The schema of a concept.
 * @returns The schema.
 */
function getConceptSchema(): PropertySchema {
	return new PropertySchemaService(createStore()).getSchema([`${V}Concept`]);
}

describe('PropertySchemaService', () => {
	it('reads the schema of a type with its superclasses', () => {
		expect(getConceptSchema().getTypes()).toEqual([`${V}Concept`, `${V}Thing`]);
	});

	it('orders the predicates by sh:order, then by where they were read, the type before its superclasses', () => {
		const predicates = getConceptSchema().getExpectations().map(expectation => expectation.predicate.slice(V.length));

		expect(predicates).toEqual(['prefLabel', 'note', 'broader', 'status', 'inScheme', 'code', 'topic', 'altLabel']);
	});

	it('joins the shape of a superclass with a restriction: the higher least count, the lower greatest', () => {
		const prefLabel = getConceptSchema().getExpectation(`${V}prefLabel`);

		expect(prefLabel).toMatchObject({
			sources: ['shape', 'restriction'],
			minCount: 1,
			maxCount: 1,
			order: 1,
			group: `${V}Labels`,
			name: 'Preferred label'
		});
		expect(prefLabel?.values).toMatchObject({ kind: 'literal', datatypes: [RDF.langString], languages: ['en', 'de'] });
	});

	it('reads sh:in as members, and the alternatives of sh:or of a shape named with sh:node', () => {
		const schema = getConceptSchema();

		expect(schema.getExpectation(`${V}status`)?.values.kind).toBe('resource');
		expect(schema.getExpectation(`${V}status`)?.values.members.map(member => member.value)).toEqual([`${V}Draft`, `${V}Final`]);
		expect(schema.getExpectation(`${V}note`)?.values).toMatchObject({ kind: undefined, datatypes: [XSD.string], classes: [`${V}Document`] });
	});

	it('prefers what a shape says of the values over the range of the predicate', () => {
		expect(getConceptSchema().getExpectation(`${V}broader`)?.values).toMatchObject({ kind: 'resource', classes: [`${V}Concept`] });
	});

	it('reads restrictions, also inside an intersection of an equivalent class', () => {
		const schema = getConceptSchema();

		expect(schema.getExpectation(`${V}inScheme`)).toMatchObject({ sources: ['restriction'], minCount: 1, values: { kind: 'resource', classes: [`${V}Scheme`] } });
		expect(schema.getExpectation(`${V}code`)).toMatchObject({ minCount: 1, maxCount: 1, values: { kind: 'literal', datatypes: [XSD.token] } });
	});

	it('expects the predicates of a domain, with the values their ranges tell, but none of the general domains', () => {
		const schema = getConceptSchema();

		expect(schema.getExpectation(`${V}altLabel`)).toMatchObject({ sources: ['domain'], values: { kind: 'literal', datatypes: [] } });
		expect(schema.getExpectation(`${V}topic`)).toMatchObject({ sources: ['domain'], values: { kind: 'literal' } });
		expect(schema.getExpectation(`${V}seeAlso`)).toBeUndefined();
	});

	it('leaves out deactivated shapes', () => {
		expect(getConceptSchema().getExpectation(`${V}inactive`)).toBeUndefined();
	});

	it('expects nothing of a resource without a type', () => {
		expect(new PropertySchemaService(createStore()).getSchema([])).toBe(PropertySchema.EMPTY);
	});

	it('tells the values of a predicate the schema does not name by its range', () => {
		const service = new PropertySchemaService(createStore());

		expect(service.getValueExpectation(`${V}broader`, [])).toMatchObject({ kind: 'resource', classes: [`${V}Thing`] });
		expect(service.getValueExpectation(`${V}broader`, [`${V}Concept`])).toMatchObject({ classes: [`${V}Concept`] });
	});

	it('reads a schema once per set of types until the store changes', () => {
		const store = createStore();
		const service = new PropertySchemaService(store);
		const schema = service.getSchema([`${V}Concept`, `${V}Thing`]);

		expect(service.getSchema([`${V}Thing`, `${V}Concept`])).toBe(schema);

		store.loadTurtle(`${PREAMBLE} v:Thing rdfs:label "Thing" .`, 'http://example.org/labels', true);

		expect(service.getSchema([`${V}Concept`, `${V}Thing`])).not.toBe(schema);
	});
});
