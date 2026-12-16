import { describe, expect, it } from 'vitest';
import { XSD } from '@faubulous/mentor-rdf/ontologies';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { PlaceholderRowData, PredicateRangeData } from '../form-editor-model';
import { getDefaultAnnotation, getDefaultValueType, getPlaceholderValueType, startsLiteral } from './new-value-type';
import { RowValue } from './row-value';

const LITERAL: RowValue = { kind: 'term', term: RdfDataFactory.literal('Oak') };

const RESOURCE: RowValue = { kind: 'term', term: RdfDataFactory.namedNode('http://example.org/Oak') };

const DATE_RANGE: PredicateRangeData = { type: 'literal', datatype: XSD.date, source: 'range' };

const OBJECT_PROPERTY: PredicateRangeData = { type: 'resource', source: 'propertyType' };

describe('getDefaultValueType', () => {
	it('gives the type of a resource resources', () => {
		expect(getDefaultValueType(true, [LITERAL], DATE_RANGE)).toEqual({ type: 'resource' });
	});

	it('follows a range before the values, with the datatype it names', () => {
		expect(getDefaultValueType(false, [RESOURCE], DATE_RANGE)).toEqual({ type: 'literal', datatype: XSD.date });
		expect(getDefaultValueType(false, [LITERAL], { type: 'resource', source: 'range' })).toEqual({ type: 'resource' });
	});

	it('follows the last value where no range tells, before the type of the property', () => {
		expect(getDefaultValueType(false, [RESOURCE, LITERAL], OBJECT_PROPERTY)).toEqual({ type: 'literal' });
		expect(getDefaultValueType(false, [LITERAL, RESOURCE], undefined)).toEqual({ type: 'resource' });
	});

	it('follows the type of the property where the row has no value, else starts text', () => {
		expect(getDefaultValueType(false, [], OBJECT_PROPERTY)).toEqual({ type: 'resource' });
		expect(getDefaultValueType(false, [], undefined)).toEqual({ type: 'literal' });
	});
});

describe('startsLiteral', () => {
	it('starts a literal from the first character where a new value starts as one, and never for a resource', () => {
		expect(startsLiteral('T', { type: 'literal' })).toBe(true);
		expect(startsLiteral(' ', { type: 'literal' })).toBe(false);
		expect(startsLiteral('a tree', { type: 'resource' })).toBe(false);
	});
});

describe('getDefaultAnnotation', () => {
	it('gives a started literal the datatype of its range, and none for text', () => {
		expect(getDefaultAnnotation({ type: 'literal', datatype: XSD.date })).toEqual({ datatype: XSD.date });
		expect(getDefaultAnnotation({ type: 'literal', datatype: XSD.string })).toEqual({});
		expect(getDefaultAnnotation({ type: 'literal' })).toEqual({});
		expect(getDefaultAnnotation({ type: 'literal', language: 'en' })).toEqual({ language: 'en' });
	});
});

describe('getPlaceholderValueType', () => {
	const row: PlaceholderRowData = { predicate: 'http://example.org/label', label: 'label', required: false };

	it('starts the value of a placeholder row as the row tells: a resource, or a literal of its datatype', () => {
		expect(getPlaceholderValueType({ ...row, valueType: 'resource' }, 'de')).toEqual({ type: 'resource' });
		expect(getPlaceholderValueType({ ...row, valueType: 'literal', datatype: XSD.date }, 'de')).toEqual({ type: 'literal', datatype: XSD.date });
		expect(getPlaceholderValueType(row, 'de')).toBeUndefined();
	});

	it('writes text in the language the form shows where the schema allows it, else in the language of the row', () => {
		expect(getPlaceholderValueType({ ...row, valueType: 'literal', language: 'en' }, undefined)).toEqual({ type: 'literal', language: 'en' });
		expect(getPlaceholderValueType({ ...row, valueType: 'literal', language: 'en' }, 'de')).toEqual({ type: 'literal', language: 'de' });
		expect(getPlaceholderValueType({ ...row, valueType: 'literal', language: 'en', languageIn: ['en', 'fr'] }, 'de')).toEqual({ type: 'literal', language: 'en' });
		expect(getPlaceholderValueType({ ...row, language: 'en' }, undefined)).toEqual({ type: 'literal', language: 'en' });
		expect(getPlaceholderValueType({ ...row, valueType: 'literal' }, undefined)).toEqual({ type: 'literal' });
	});
});
