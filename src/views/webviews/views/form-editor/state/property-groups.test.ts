import { describe, expect, it } from 'vitest';
import { OWL, RDF, RDFS, SKOS } from '@faubulous/mentor-rdf';
import { PropertyGroups } from './property-groups';

const OWL_NAMESPACE = 'http://www.w3.org/2002/07/owl#';

/**
 * Groups of naming, logic, the rest and provenance, where the namespace of OWL is logic but for
 * owl:versionInfo, which is provenance.
 * @param leading The predicates that lead their group.
 * @returns The groups.
 */
function createGroups(leading: readonly string[] = []): PropertyGroups {
	return new PropertyGroups([
		{ name: 'Naming', predicates: [RDFS.label, RDFS.comment] },
		{ name: 'Logic', predicates: [RDF.type, RDFS.subClassOf, OWL_NAMESPACE] },
		{ name: 'Properties', predicates: [] },
		{ name: 'Provenance', predicates: [OWL.versionInfo, RDFS.isDefinedBy] }
	], leading);
}

describe('PropertyGroups', () => {
	it('finds the group of a predicate by its IRI, else by its namespace, else the group of the rest', () => {
		const groups = createGroups();

		expect(groups.indexOf(RDFS.comment)).toBe(0);
		expect(groups.indexOf(OWL.equivalentClass)).toBe(1);
		expect(groups.indexOf(OWL.versionInfo)).toBe(3);
		expect(groups.indexOf(SKOS.broader)).toBe(2);
	});

	it('takes the longest namespace of a predicate, and puts the rest after all groups where no group takes it', () => {
		const groups = new PropertyGroups([
			{ name: 'Wide', predicates: ['http://example.org/'] },
			{ name: 'Narrow', predicates: ['http://example.org/vocab#'] }
		]);

		expect(groups.indexOf('http://example.org/vocab#p')).toBe(1);
		expect(groups.indexOf('http://example.org/p')).toBe(0);
		expect(groups.indexOf(RDFS.label)).toBe(2);
	});

	it('sorts by group, keeping the order of the document within a group but for the predicates that lead it', () => {
		const groups = createGroups([RDF.type]);
		const sorted = groups.sort([RDFS.isDefinedBy, RDFS.subClassOf, SKOS.broader, RDF.type, RDFS.comment, RDFS.label], predicate => predicate);

		expect(sorted).toEqual([RDFS.comment, RDFS.label, RDF.type, RDFS.subClassOf, SKOS.broader, RDFS.isDefinedBy]);
	});

	it('writes a new predicate after the last of its group, or where it leads it before the first', () => {
		const groups = createGroups([RDF.type]);
		const written = [RDFS.label, RDFS.subClassOf, OWL.disjointWith, RDFS.isDefinedBy];

		expect(groups.positionOf(OWL.equivalentClass, written)).toEqual({ target: OWL.disjointWith, placement: 'after' });
		expect(groups.positionOf(RDF.type, written)).toEqual({ target: RDFS.subClassOf, placement: 'before' });
	});

	it('writes a predicate of a group the subject has none of before the first of a later group, else after the others', () => {
		const groups = createGroups();

		expect(groups.positionOf(SKOS.broader, [RDFS.label, OWL.versionInfo])).toEqual({ target: OWL.versionInfo, placement: 'before' });
		expect(groups.positionOf(OWL.versionInfo, [RDFS.label, SKOS.broader])).toBeUndefined();
	});

	it('keeps a position asked for next to a predicate of the same group, and replaces one next to another group', () => {
		const groups = createGroups();
		const written = [RDFS.label, RDFS.comment, RDFS.subClassOf];

		expect(groups.resolvePosition(RDFS.comment, { target: RDFS.label, placement: 'before' }, written)).toEqual({ target: RDFS.label, placement: 'before' });
		expect(groups.resolvePosition(RDFS.comment, { target: RDFS.subClassOf, placement: 'after' }, written)).toEqual({ target: RDFS.comment, placement: 'after' });
		expect(groups.resolvePosition(SKOS.broader, undefined, written)).toBeUndefined();
	});
});
