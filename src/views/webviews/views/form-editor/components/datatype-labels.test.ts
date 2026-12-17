import { describe, expect, it } from 'vitest';
import { XSD } from '@faubulous/mentor-rdf/ontologies';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getDatatypeName, getDatatypeProblem, getLiteralAnnotation, getLiteralAnnotationData, getPrefixedNameIn } from './datatype-labels';

const GEO = 'http://www.opengis.net/ont/geosparql#';

const prefixedNameOf = getPrefixedNameIn([{ prefix: 'xsd', iri: 'http://www.w3.org/2001/XMLSchema#' }, { prefix: 'geo', iri: GEO }]);

describe('datatype labels', () => {
	it('names XSD datatypes by their local name, others by their prefixed name or local name', () => {
		expect(getDatatypeName(RdfDataFactory.namedNode(XSD.date), prefixedNameOf)).toBe('date');
		expect(getDatatypeName(RdfDataFactory.namedNode(`${GEO}wktLiteral`), prefixedNameOf)).toBe('geo:wktLiteral');
		expect(getDatatypeName(RdfDataFactory.namedNode('http://example.org/units#celsius'), prefixedNameOf)).toBe('celsius');
	});

	it('says that a text its datatype does not take is not written, and why', () => {
		expect(getDatatypeProblem('date', XSD.date, '2020-13-45')).toBe('Not written to the file: there is no month 13.');
		expect(getDatatypeProblem('byte', XSD.byte, '300')).toBe('Not written to the file: expected an integer from -128 to 127.');
		expect(getDatatypeProblem('ex:code', 'http://example.org/code', 'a')).toBe('Not written to the file: not a valid ex:code.');
	});

	it('tags a literal by its language in standard form or by its datatype, and a plain string not at all', () => {
		expect(getLiteralAnnotation(RdfDataFactory.literal('Baum', 'de-de'), prefixedNameOf)).toBe('de-DE');
		expect(getLiteralAnnotation(RdfDataFactory.literal('42', RdfDataFactory.namedNode(XSD.integer)), prefixedNameOf)).toBe('integer');
		expect(getLiteralAnnotation(RdfDataFactory.literal('Tree'), prefixedNameOf)).toBeUndefined();
	});

	it('gives the tag of a field the IRI of its datatype or the name of its language as tooltip, and an accessible name that changes it', () => {
		expect(getLiteralAnnotationData(RdfDataFactory.literal('2019-04-05', RdfDataFactory.namedNode(XSD.date)), prefixedNameOf)).toEqual({ text: 'date', tooltip: XSD.date, accessibleName: 'Datatype date, change' });
		expect(getLiteralAnnotationData(RdfDataFactory.literal('Baum', 'de-de'), prefixedNameOf)).toEqual({ text: 'de-DE', tooltip: `Language: ${new Intl.DisplayNames(undefined, { type: 'language' }).of('de-DE')}`, accessibleName: 'Language de-DE, change' });
	});
});
