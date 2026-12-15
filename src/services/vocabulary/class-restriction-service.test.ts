import { describe, expect, it } from 'vitest';
import { Store, XSD, _OWL, _RDFS, _XSD } from '@faubulous/mentor-rdf';
import { ClassRestrictionData, ClassRestrictionService } from './class-restriction-service';

const V = 'http://example.org/vocabulary#';

const PREAMBLE = `@prefix v: <${V}> .\n@prefix owl: <${_OWL}> .\n@prefix rdfs: <${_RDFS}> .\n@prefix xsd: <${_XSD}> .\n`;

/**
 * The restrictions of a pizza class over a store with restrictions of values, counts, unions,
 * enumerations and an inverse property.
 * @returns The restrictions.
 */
function getPizzaRestrictions(): readonly ClassRestrictionData[] {
	const store = new Store();

	store.loadTurtle(`${PREAMBLE}
		v:Pizza rdfs:subClassOf
			[ owl:onProperty v:hasBase ; owl:hasValue v:ThinBase ] ,
			[ owl:onProperty v:hasTopping ; owl:allValuesFrom [ owl:unionOf ( v:Cheese v:Tomato ) ] ] ,
			[ owl:onProperty v:hasTopping ; owl:onClass v:Cheese ; owl:minQualifiedCardinality 2 ] ,
			[ owl:onProperty v:size ; owl:allValuesFrom [ owl:oneOf ( "small" "large" ) ] ; owl:maxCardinality 1 ] ,
			[ owl:onProperty v:price ; owl:someValuesFrom xsd:decimal ] ,
			[ owl:onProperty v:anything ; owl:allValuesFrom owl:Thing ] ,
			[ owl:onProperty [ owl:inverseOf v:servedWith ] ; owl:someValuesFrom v:Drink ] .
	`, 'http://example.org/pizza', true);

	return new ClassRestrictionService(store).getRestrictions(`${V}Pizza`);
}

/**
 * The restrictions of the pizza class on a property.
 * @param name The local name of the property.
 * @returns The restrictions, in the order they were read.
 */
function getPizzaRestrictionsOn(name: string): ClassRestrictionData[] {
	return getPizzaRestrictions().filter(restriction => restriction.property === `${V}${name}`);
}

describe('ClassRestrictionService', () => {
	it('reads owl:hasValue as a member that must occur', () => {
		const [hasBase] = getPizzaRestrictionsOn('hasBase');

		expect(hasBase).toMatchObject({ minCount: 1, values: { kind: 'resource' } });
		expect(hasBase?.values.members.map(member => member.value)).toEqual([`${V}ThinBase`]);
	});

	it('reads the members of a union as classes, and a qualified least count', () => {
		const restrictions = getPizzaRestrictionsOn('hasTopping');

		expect(restrictions.map(restriction => restriction.values.classes)).toEqual([[`${V}Cheese`, `${V}Tomato`], [`${V}Cheese`]]);
		expect(restrictions.map(restriction => restriction.minCount)).toEqual([undefined, 2]);
	});

	it('reads an enumeration as literal members, with the greatest count', () => {
		const [size] = getPizzaRestrictionsOn('size');

		expect(size).toMatchObject({ maxCount: 1, values: { kind: 'literal' } });
		expect(size?.values.members.map(member => member.value)).toEqual(['small', 'large']);
	});

	it('reads a datatype as literals of it that must occur', () => {
		expect(getPizzaRestrictionsOn('price')[0]).toMatchObject({ minCount: 1, values: { kind: 'literal', datatypes: [XSD.decimal] } });
	});

	it('tells nothing of values in owl:Thing, and leaves out restrictions on inverse properties', () => {
		expect(getPizzaRestrictionsOn('anything')[0].values).toMatchObject({ kind: undefined, classes: [], datatypes: [] });
		expect(getPizzaRestrictions()).toHaveLength(6);
	});
});
