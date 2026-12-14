import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import { MANCHESTER_EX as EX, createManchesterFixture } from '@src/utilities/mocks/manchester-fixtures';
import { getEntry } from '@src/services/resource/resource-index';

describe('ManchesterSyntaxService', () => {
	it('gives the names of the tokens of an expression the labels and glyphs of their resources', () => {
		const fixture = createManchesterFixture();
		const read = fixture.service.read("Pizza and ('has topping' some Cheese)", 'class', fixture.context);
		const names = read.tokens.filter(token => token.kind === 'entity');

		expect(names.map(token => token.label)).toEqual(['Pizza', 'has topping', 'Cheese']);
		expect(names.every(token => token.iconName !== undefined)).toBe(true);
	});

	it('writes the labels of several words without quotes, and the name of a resource as a row shows it', () => {
		const fixture = createManchesterFixture('ex:Margherita rdfs:subClassOf [ owl:onProperty ex:hasTopping ; owl:someValuesFrom ex:Cheese ] .\n');
		const restriction = [...fixture.index.entries.values()].find(entry => entry.term.termType === 'BlankNode')!.term;
		const written = fixture.service.write(restriction, node => getEntry(fixture.index, node)?.quads ?? [], 'class', fixture.context)!;

		expect(written.text).toBe('has topping some Cheese');
		expect(written.tokens.map(token => [token.range.start, token.range.end])).toEqual([[0, 11], [12, 16], [17, 23]]);
		expect(fixture.service.writeName(`${EX}hasTopping`, fixture.context).text).toBe('has topping');
	});

	it('writes the resources of a row by their labels even where other resources share them, but by their unique names where two values of the row do', () => {
		const fixture = createManchesterFixture();
		const names = (iris: string[]) => fixture.service.writeNames(iris, fixture.context).map(name => name.text);

		expect(fixture.service.writeName(`${EX}Twin1`, fixture.context).text).toBe('ex:Twin1');
		expect(names([`${EX}Twin1`, `${EX}hasTopping`])).toEqual(['Twin', 'has topping']);
		expect(names([`${EX}Twin1`, `${EX}Twin2`, `${EX}unlabelled`])).toEqual(['ex:Twin1', 'ex:Twin2', 'ex:unlabelled']);
	});

	it('reads a label several resources share as the resource the text tells it stands for, and as none where it tells none', () => {
		const fixture = createManchesterFixture();
		const bound = fixture.service.read('Twin, Pizza', undefined, fixture.context, undefined, { Twin: `${EX}Twin2` });
		const unbound = fixture.service.read('Twin, Pizza', undefined, fixture.context);

		expect(bound.problems).toEqual([]);
		expect(bound.expressions.map(expression => expression.term.value)).toEqual([`${EX}Twin2`, `${EX}Pizza`]);
		expect(unbound.problems).not.toEqual([]);
	});

	it('reads the labels of several words without quotes, and asks for completions inside them', () => {
		const fixture = createManchesterFixture();
		const read = fixture.service.read('has topping some Cheese', 'class', fixture.context, 4);

		expect(read.problems).toEqual([]);
		expect(read.tokens.filter(token => token.kind === 'entity').map(token => [token.iri, token.range.start, token.range.end])).toEqual([[`${EX}hasTopping`, 0, 11], [`${EX}Cheese`, 17, 23]]);
	});
});
