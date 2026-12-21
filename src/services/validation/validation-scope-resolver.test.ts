import { describe, expect, test } from 'vitest';
import { ValidationConfiguration } from '@src/services/core/configuration/validation-configuration';
import { ValidationScopeResolver } from './validation-scope-resolver';

const RDF_EXTENSIONS = ['.ttl', '.nt'];

const CORE_SHAPES = { path: '.mentor/shapes/core.ttl' };

const TAXONOMY_SHAPES = { path: '.mentor/shapes/taxonomy.ttl' };

const SHAPE = 'https://example.org/shapes#ClassShape';

/**
 * Creates a resolver over a validation section with the given entries.
 * @param configuration The scopes and exclusions of the section.
 */
function createResolver(configuration: Partial<ValidationConfiguration> = {}): ValidationScopeResolver {
	return new ValidationScopeResolver({ scopes: [], exclusions: [], suppressions: [], maxFileStatements: 50000, ...configuration }, RDF_EXTENSIONS);
}

describe('ValidationScopeResolver', () => {
	test('applies a shapes graph without a scope to every file', () => {
		const resolver = createResolver({ scopes: [{ shapes: [TAXONOMY_SHAPES.path], files: ['taxonomy/**'] }] });

		expect(resolver.appliesTo(CORE_SHAPES, { path: 'ontologies/plant.ttl' })).toBe(true);
		expect(resolver.appliesTo(CORE_SHAPES, { path: 'notebook.mnb', fragment: 'cell-1' })).toBe(true);
	});

	test('restricts a scoped shapes graph to the files of all its scopes', () => {
		const resolver = createResolver({
			scopes: [
				{ shapes: ['.mentor/shapes/taxonomy*.ttl'], files: ['taxonomy/**'] },
				{ shapes: [TAXONOMY_SHAPES.path], files: ['glossary.ttl'] },
			],
		});

		expect(resolver.appliesTo(TAXONOMY_SHAPES, { path: 'taxonomy/terms.ttl' })).toBe(true);
		expect(resolver.appliesTo(TAXONOMY_SHAPES, { path: 'glossary.ttl' })).toBe(true);
		expect(resolver.appliesTo(TAXONOMY_SHAPES, { path: 'ontologies/plant.ttl' })).toBe(false);
	});

	test('removes the files of a shapes graph exclusion from its reach', () => {
		const resolver = createResolver({
			scopes: [{ shapes: [CORE_SHAPES.path], files: ['ontologies/**'] }],
			exclusions: [{ kind: 'shapesGraph', shapes: [CORE_SHAPES.path], files: ['ontologies/legacy/**'] }],
		});

		expect(resolver.appliesTo(CORE_SHAPES, { path: 'ontologies/plant.ttl' })).toBe(true);
		expect(resolver.appliesTo(CORE_SHAPES, { path: 'ontologies/legacy/plant.ttl' })).toBe(false);
	});

	test('switches a shapes graph off with an exclusion from all files', () => {
		const resolver = createResolver({ exclusions: [{ kind: 'shapesGraph', shapes: ['.mentor/shapes/*.ttl'], files: ['**'] }] });

		expect(resolver.appliesTo(CORE_SHAPES, { path: 'plant.ttl' })).toBe(false);
		expect(resolver.appliesTo(CORE_SHAPES, { path: 'ontologies/plant.ttl' })).toBe(false);
	});

	test('gives the shapes excluded from a file', () => {
		const resolver = createResolver({ exclusions: [{ kind: 'shape', shape: SHAPE, files: ['vendor/**'] }] });

		expect([...resolver.getExcludedShapes({ path: 'vendor/plant.ttl' })]).toEqual([SHAPE]);
		expect([...resolver.getExcludedShapes({ path: 'plant.ttl' })]).toEqual([]);
	});

	test('gives the result suppressions and the severity overrides that concern a file', () => {
		const resultSuppression = { kind: 'result' as const, focusNode: 'https://example.org/plant#Pump', shape: SHAPE, constraint: 'NonconformingIri' };
		const everywhere = { kind: 'severity' as const, shape: SHAPE, severity: 'Info' as const };
		const vendor = { kind: 'severity' as const, shape: SHAPE, severity: 'Violation' as const, files: ['vendor/**'] };
		const resolver = createResolver({ suppressions: [resultSuppression, everywhere, vendor] });

		expect(resolver.getSuppressions({ path: 'vendor/plant.ttl' })).toEqual([resultSuppression, everywhere, vendor]);
		expect(resolver.getSuppressions({ path: 'plant.ttl' })).toEqual([resultSuppression, everywhere]);
	});

	test('tells which files are excluded as data', () => {
		const resolver = createResolver({ exclusions: [{ kind: 'data', data: ['archive/**'] }] });

		expect(resolver.isExcludedAsData({ path: 'archive/2025/plant.ttl' })).toBe(true);
		expect(resolver.isExcludedAsData({ path: 'plant.ttl' })).toBe(false);
	});
});
