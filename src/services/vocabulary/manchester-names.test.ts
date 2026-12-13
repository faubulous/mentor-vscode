import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import { _XSD } from '@faubulous/mentor-rdf';
import { MANCHESTER_EX as EX, createManchesterFixture } from '@src/utilities/mocks/manchester-fixtures';

/**
 * The names of the document of the fixtures.
 * @returns The names.
 */
function names() {
	const fixture = createManchesterFixture();

	return fixture.service.namesOf(fixture.context);
}

describe('ManchesterNames', () => {
	it('names an entity by its label, quoted where it is not one simple name', () => {
		const manchester = names();

		expect(manchester.nameOf(`${EX}Pizza`)).toBe('Pizza');
		expect(manchester.nameOf(`${EX}hasTopping`)).toBe('\'has topping\'');
	});

	it('names an entity by its prefixed name where its label names another entity too, or it has none', () => {
		const manchester = names();

		expect(manchester.nameOf(`${EX}Twin1`)).toBe('ex:Twin1');
		expect(manchester.nameOf(`${EX}unlabelled`)).toBe('ex:unlabelled');
		expect(manchester.nameOf('http://other.org/x')).toBe('<http://other.org/x>');
	});

	it('resolves labels, quoted or not, and prefixed names, and tells a label several entities share', () => {
		const manchester = names();

		expect(manchester.resolve({ form: 'simple', text: 'Pizza' })).toEqual({ iri: `${EX}Pizza` });
		expect(manchester.resolve({ form: 'quoted', text: 'has topping' })).toEqual({ iri: `${EX}hasTopping` });
		expect(manchester.resolve({ form: 'prefixed', text: 'ex:Cheese' })).toEqual({ iri: `${EX}Cheese` });
		expect(manchester.resolve({ form: 'simple', text: 'Twin' })).toEqual({ ambiguous: [`${EX}Twin1`, `${EX}Twin2`] });
		expect(manchester.resolve({ form: 'simple', text: 'Pasta' })).toBeUndefined();
	});

	it('tells the kinds of entities by their types, and XSD datatypes', () => {
		const manchester = names();

		expect([`${EX}Pizza`, `${EX}hasTopping`, `${EX}hasCalories`, `${EX}margherita`, `${_XSD}integer`, `${EX}unknown`].map(iri => manchester.kindOf(iri)))
			.toEqual(['class', 'objectProperty', 'dataProperty', 'individual', 'datatype', undefined]);
	});

	it('reads the names of a document once per version of the store', () => {
		const fixture = createManchesterFixture();

		expect(fixture.service.namesOf(fixture.context)).toBe(fixture.service.namesOf(fixture.context));
	});
});
