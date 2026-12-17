import { describe, expect, it } from 'vitest';
import { OWL, RDFS } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { createResourceListItem } from '@src/utilities/mocks/resource-list-item-fixtures';
import { ResourcePillData } from './resource-card-data';
import { LabelIriRule } from './label-iri-rule';

const EX = 'http://example.org/';

/**
 * The pill of a type, as a card header names it.
 * @param iri The IRI of the type.
 * @returns The pill.
 */
function typePill(iri: string): ResourcePillData {
	return { subject: RdfDataFactory.namedNode(iri), label: iri, hasLabel: false, iconName: 'mentor-rdf-class' };
}

describe('LabelIriRule', () => {
	it('writes the local part of a class in PascalCase and of a property in camelCase, and leaves other resources', () => {
		expect(LabelIriRule.caseOf([RDFS.Class])).toBe('pascal');
		expect(LabelIriRule.caseOf([OWL.ObjectProperty])).toBe('camel');
		expect(LabelIriRule.caseOf([`${EX}Tree`])).toBeUndefined();
	});

	it('tells a new resource that was not named yet by its local part and by its IRI', () => {
		expect(LabelIriRule.isPlaceholder('NewResource')).toBe(true);
		expect(LabelIriRule.isPlaceholder('NewResource12')).toBe(true);
		expect(LabelIriRule.isPlaceholder('NewResourceType')).toBe(false);
		expect(LabelIriRule.isPlaceholderResource(RdfDataFactory.namedNode(`${EX}NewResource2`))).toBe(true);
		expect(LabelIriRule.isPlaceholderResource(RdfDataFactory.namedNode(`${EX}MyNewResource`))).toBe(false);
		expect(LabelIriRule.isPlaceholderResource(RdfDataFactory.blankNode('NewResource'))).toBe(false);
	});

	it('makes the IRI a label gives in the namespace of the resource, unless it is the same or cannot be written as it is', () => {
		expect(LabelIriRule.iriOf(`${EX}NewResource`, 'NewResource', 'Apple tree', 'pascal')).toBe(`${EX}AppleTree`);
		expect(LabelIriRule.iriOf(`${EX}AppleTree`, 'AppleTree', 'apple  tree', 'pascal')).toBeUndefined();
		expect(LabelIriRule.iriOf(`${EX}NewResource`, 'NewResource', '42 trees', 'pascal')).toBeUndefined();
		expect(LabelIriRule.iriOf(`${EX}NewResource`, 'NewResource', '…', 'pascal')).toBeUndefined();
	});

	it('offers the IRI its label gives to a class in use, and none to a new resource, whose IRI follows by itself', () => {
		const types = [typePill(OWL.Class)];

		expect(LabelIriRule.offeredIriOf(createResourceListItem('Tree', { localPart: 'Tree', types }), 'Oak tree')).toBe(`${EX}OakTree`);
		expect(LabelIriRule.offeredIriOf(createResourceListItem('NewResource', { localPart: 'NewResource', types }), 'Oak tree')).toBeUndefined();
		expect(LabelIriRule.offeredIriOf(createResourceListItem('Oak', { localPart: 'Oak', types: [typePill(`${EX}Tree`)] }), 'Birch')).toBeUndefined();
	});

	it('names an IRI with the prefix its resource is written with, else in full', () => {
		const tree = createResourceListItem('Tree', { localPart: 'Tree' });

		expect(LabelIriRule.nameOf(tree, `${EX}OakTree`)).toBe('ex:OakTree');
		expect(LabelIriRule.nameOf(tree, 'http://other.org/OakTree')).toBe('http://other.org/OakTree');
		expect(LabelIriRule.nameOf({ ...tree, prefixedName: undefined }, `${EX}OakTree`)).toBe(`${EX}OakTree`);
	});
});
