import { describe, expect, test } from 'vitest';
import { RepositoryConfigurationParser } from './repository-configuration-parser';
import { DEFAULT_MAX_FILE_STATEMENTS } from './repository-configuration';

const SHAPE = 'https://example.org/shapes#ClassShape';

/**
 * Parses a validation section given as an object.
 * @param validation The validation section.
 */
function parseValidation(validation: unknown) {
	return new RepositoryConfigurationParser().parse(JSON.stringify({ validation }));
}

describe('RepositoryConfigurationParser', () => {
	test('reads an empty file as an empty configuration', () => {
		const result = new RepositoryConfigurationParser().parse('{}');

		expect(result.problems).toEqual([]);
		expect(result.configuration?.validation).toEqual({ scopes: [], exclusions: [], suppressions: [], maxFileStatements: DEFAULT_MAX_FILE_STATEMENTS });
	});

	test('reads scopes, the three kinds of exclusion and the two kinds of suppression', () => {
		const result = parseValidation({
			maxFileStatements: 1000,
			scopes: [{ shapes: ['.mentor/shapes/taxonomy*.ttl'], files: ['taxonomy/**'] }],
			exclusions: [
				{ shapes: ['test/**/*.ttl'], files: ['**'], reason: 'Test fixtures' },
				{ shape: SHAPE, files: ['vendor/**'] },
				{ data: ['archive/**'] },
			],
			suppressions: [
				{ focusNode: 'https://example.org/Pump', shape: SHAPE, constraint: 'NonconformingIri' },
				{ shape: SHAPE, severity: 'Info', files: ['vendor/**'] },
			],
		});

		expect(result.problems).toEqual([]);
		expect(result.configuration?.validation).toMatchObject({
			maxFileStatements: 1000,
			scopes: [{ shapes: ['.mentor/shapes/taxonomy*.ttl'], files: ['taxonomy/**'] }],
			exclusions: [
				{ kind: 'shapesGraph', shapes: ['test/**/*.ttl'], files: ['**'], reason: 'Test fixtures' },
				{ kind: 'shape', shape: SHAPE, files: ['vendor/**'] },
				{ kind: 'data', data: ['archive/**'] },
			],
			suppressions: [
				{ kind: 'result', focusNode: 'https://example.org/Pump', shape: SHAPE, constraint: 'NonconformingIri' },
				{ kind: 'severity', shape: SHAPE, severity: 'Info', files: ['vendor/**'] },
			],
		});
	});

	test('accepts constraint components by their sh: name', () => {
		const result = parseValidation({
			suppressions: [{ focusNode: 'https://example.org/Pump', shape: SHAPE, constraint: 'sh:MinCountConstraintComponent', path: 'http://www.w3.org/2000/01/rdf-schema#label' }],
		});

		expect(result.problems).toEqual([]);
		expect(result.configuration?.validation.suppressions).toHaveLength(1);
	});

	test('has no configuration when the file is not JSON, and reports a syntax problem', () => {
		const result = new RepositoryConfigurationParser().parse('{ "validation": ');

		expect(result.configuration).toBeUndefined();
		expect(result.problems.length).toBeGreaterThan(0);
		expect(result.problems.every(problem => problem.kind === 'syntax')).toBe(true);
	});

	test('rejects comments, so the CLI and the editor read the same JSON', () => {
		const result = new RepositoryConfigurationParser().parse('{ // comment\n}');

		expect(result.configuration).toBeUndefined();
	});

	test.each([
		['the root is not an object', '[]'],
		['the validation section is not an object', '{ "validation": [] }'],
		['a list is not a list', '{ "validation": { "scopes": {} } }'],
	])('has no configuration when %s', (_, text) => {
		const result = new RepositoryConfigurationParser().parse(text);

		expect(result.configuration).toBeUndefined();
		expect(result.problems).toEqual([expect.objectContaining({ kind: 'file' })]);
	});

	test.each([
		['a scope without files', { scopes: [{ shapes: ['a.ttl'] }] }],
		['a glob that leaves the workspace', { scopes: [{ shapes: ['../a.ttl'], files: ['**'] }] }],
		['an exclusion of two kinds', { exclusions: [{ shape: SHAPE, data: ['a/**'], files: ['**'] }] }],
		['an exclusion of a shape that is no IRI', { exclusions: [{ shape: 'ClassShape', files: ['**'] }] }],
		['a suppression without a focus node', { suppressions: [{ shape: SHAPE, constraint: 'NonconformingIri' }] }],
		['a misspelled constraint component', { suppressions: [{ focusNode: 'https://example.org/Pump', shape: SHAPE, constraint: 'sh:minCount' }] }],
		['an unknown severity', { suppressions: [{ shape: SHAPE, severity: 'Error' }] }],
		['an entry that is no object', { exclusions: ['a/**'] }],
	])('leaves out and reports %s, keeping the rest', (_, validation) => {
		const result = parseValidation({ ...validation, scopes: [...((validation as any).scopes ?? []), { shapes: ['b.ttl'], files: ['**'] }] });

		expect(result.problems).toEqual([expect.objectContaining({ kind: 'entry' })]);
		expect(result.configuration?.validation.scopes).toContainEqual(expect.objectContaining({ shapes: ['b.ttl'] }));
	});

	test('reports a size limit that is not a positive whole number and keeps the default', () => {
		const result = parseValidation({ maxFileStatements: -1 });

		expect(result.problems).toEqual([expect.objectContaining({ kind: 'entry' })]);
		expect(result.configuration?.validation.maxFileStatements).toBe(DEFAULT_MAX_FILE_STATEMENTS);
	});

	test('ignores keys it does not know', () => {
		const result = new RepositoryConfigurationParser().parse(JSON.stringify({ index: { useGitIgnore: true }, future: 1, validation: { future: [] } }));

		expect(result.problems).toEqual([]);
		expect(result.configuration).toBeDefined();
	});

	test('places an entry problem on the entry', () => {
		const text = '{ "validation": { "exclusions": [ { "data": [] } ] } }';
		const result = new RepositoryConfigurationParser().parse(text);
		const problem = result.problems[0];

		expect(text.slice(problem.offset, problem.offset + problem.length)).toBe('{ "data": [] }');
	});
});
