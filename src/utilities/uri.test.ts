import { describe, it, expect } from 'vitest';
import { toJsonId, getIriFromNodeId, getLocalPartAndQuery, getNamespace, getCommonNamespace, getLocalPartOffset, toDisplayPath, getFileName, getPath, getFolderPath, shortenPathStart, getLocalPartFromLabel } from '@src/utilities/uri';

describe('toJsonId', () => {
	it('converts http URI to dot-separated identifier', () => {
		expect(toJsonId('http://example.org/path/to/resource')).toBe('example.org.path.to.resource');
	});

	it('strips trailing dot', () => {
		expect(toJsonId('http://example.org/')).toBe('example.org');
	});

	it('returns undefined for URIs with no authority (no //)', () => {
		expect(toJsonId('urn:example:resource')).toBeUndefined();
	});

	it('returns the input unchanged when falsy', () => {
		expect(toJsonId('')).toBe('');
	});

	it('preserves dots in the domain', () => {
		// Trailing dot is stripped by the slice(0,-1) call
		expect(toJsonId('https://www.w3.org/2002/07/owl#')).toBe('www.w3.org.2002.07.owl');
	});

	it('replaces # and / with dots', () => {
		const result = toJsonId('http://www.w3.org/ns/shacl#');
		// Trailing dot stripped
		expect(result).toBe('www.w3.org.ns.shacl');
	});
});

describe('getIriFromNodeId', () => {
	it('extracts IRI from angle-bracket node ID', () => {
		expect(getIriFromNodeId('<http://example.org/Thing>')).toBe('http://example.org/Thing');
	});

	it('returns the string unchanged when no angle brackets are present', () => {
		expect(getIriFromNodeId('http://example.org/Thing')).toBe('http://example.org/Thing');
	});

	it('returns the string unchanged when < appears after >', () => {
		expect(getIriFromNodeId('>invalid<')).toBe('>invalid<');
	});

	it('handles an empty angle-bracket pair', () => {
		expect(getIriFromNodeId('<>')).toBe('');
	});

	it('extracts IRI when there are multiple angle brackets (uses last pair)', () => {
		// lastIndexOf('<') and lastIndexOf('>') — uses last occurrences
		expect(getIriFromNodeId('abc <http://example.org/Thing>')).toBe('http://example.org/Thing');
	});
});

describe('getLocalPartAndQuery', () => {
	it('returns the fragment part when the IRI contains #', () => {
		expect(getLocalPartAndQuery('http://example.org/ontology#Thing')).toBe('Thing');
	});

	it('returns the last path segment when there is no #', () => {
		expect(getLocalPartAndQuery('http://example.org/ontology/Thing')).toBe('Thing');
	});

	it('returns the IRI itself when there is no local part', () => {
		expect(getLocalPartAndQuery('Thing')).toBe('Thing');
	});

	it('returns the full IRI when split on # yields an empty last element (falls back to iri)', () => {
		// split('#').pop() returns '' which is falsy, so the || iri branch fires
		expect(getLocalPartAndQuery('http://example.org/ontology#')).toBe('http://example.org/ontology#');
	});

	it('returns the full IRI when split on / yields an empty last element', () => {
		// split('/').pop() returns '' which is falsy, so the || iri branch fires
		expect(getLocalPartAndQuery('http://example.org/ontology/')).toBe('http://example.org/ontology/');
	});
});

describe('getNamespace', () => {
	it('cuts an IRI after its last hash or slash', () => {
		expect(getNamespace('http://example.org/ns#Thing')).toBe('http://example.org/ns#');
		expect(getNamespace('http://purl.obolibrary.org/obo/BFO_0000015')).toBe('http://purl.obolibrary.org/obo/');
		expect(getNamespace('urn:x')).toBe('');
	});
});

describe('getCommonNamespace', () => {
	it('gives the namespace most IRIs are in, the first met where several are as common', () => {
		expect(getCommonNamespace(['http://a.org/1', 'http://b.org/1', 'http://b.org/2'])).toBe('http://b.org/');
		expect(getCommonNamespace(['http://a.org/1', 'http://b.org/1', 'http://b.org/2', 'http://a.org/2'])).toBe('http://a.org/');
		expect(getCommonNamespace([])).toBeUndefined();
	});
});

describe('toDisplayPath', () => {
	it('strips workspace:/// scheme and decodes percent-encoded characters', () => {
		expect(toDisplayPath('workspace:///my%20shapes/file.ttl')).toBe('my shapes/file.ttl');
	});

	it('strips file:/// scheme and decodes percent-encoded characters', () => {
		expect(toDisplayPath('file:///home/user/my%20project/query.sparql')).toBe('home/user/my project/query.sparql');
	});

	it('returns a plain path unchanged (no scheme, no encoding)', () => {
		expect(toDisplayPath('models/thing.ttl')).toBe('models/thing.ttl');
	});

	it('does not strip two-slash scheme (http://)', () => {
		expect(toDisplayPath('http://example.org/path')).toBe('http://example.org/path');
	});

	it('decodes multiple encoded segments', () => {
		expect(toDisplayPath('workspace:///my%20folder/sub%20dir/file.ttl')).toBe('my folder/sub dir/file.ttl');
	});

	it('is a no-op for an already-decoded native path', () => {
		expect(toDisplayPath('/home/user/my project/file.ttl')).toBe('/home/user/my project/file.ttl');
	});
});

describe('getFileName', () => {
	it('returns the last path segment', () => {
		expect(getFileName('file:///workspace/models/thing.ttl')).toBe('thing.ttl');
	});

	it('returns the URI itself when there are no slashes', () => {
		expect(getFileName('thing.ttl')).toBe('thing.ttl');
	});

	it('returns empty string when URI ends with /', () => {
		expect(getFileName('file:///workspace/')).toBe('');
	});

	it('works with a plain filename', () => {
		expect(getFileName('data.rdf')).toBe('data.rdf');
	});

	it('decodes percent-encoded filename from workspace URI', () => {
		expect(getFileName('workspace:///shapes/my%20shapes.ttl')).toBe('my shapes.ttl');
	});

	it('decodes percent-encoded filename from file URI', () => {
		expect(getFileName('file:///home/user/my%20project/query.sparql')).toBe('query.sparql');
	});
});

describe('getPath', () => {
	it('returns the directory part of a URI without scheme prefix', () => {
		expect(getPath('file:///workspace/models/thing.ttl')).toBe('workspace/models');
	});

	it('returns the URI itself when there are no slashes', () => {
		expect(getPath('thing.ttl')).toBe('thing.ttl');
	});

	it('strips only the last segment', () => {
		expect(getPath('http://example.org/a/b/c')).toBe('http://example.org/a/b');
	});

	it('decodes percent-encoded path from workspace URI', () => {
		expect(getPath('workspace:///my%20shapes/sub%20dir/file.ttl')).toBe('my shapes/sub dir');
	});

	it('leaves an already-decoded native path unchanged', () => {
		expect(getPath('/home/user/my project/models/thing.ttl')).toBe('/home/user/my project/models');
	});
});

describe('getFolderPath', () => {
	it('returns the folder part of a workspace URI', () => {
		expect(getFolderPath('workspace:///queries/dbpedia/cities.rq')).toBe('queries/dbpedia');
	});

	it('returns an empty string when the URI has no folder part', () => {
		expect(getFolderPath('census.rq')).toBe('');
	});

	it('returns an empty string for a file at the workspace root', () => {
		expect(getFolderPath('workspace:///census.rq')).toBe('');
	});

	it('decodes percent-encoded folder segments', () => {
		expect(getFolderPath('workspace:///my%20shapes/sub%20dir/file.ttl')).toBe('my shapes/sub dir');
	});

	it('does not decode twice, so a literal percent escape survives', () => {
		expect(getFolderPath('workspace:///100%25%20done/file.ttl')).toBe('100% done');
	});
});

describe('shortenPathStart', () => {
	it('returns the path unchanged when it fits the budget', () => {
		expect(shortenPathStart('queries/dbpedia', 40)).toBe('queries/dbpedia');
	});

	it('drops leading segments and marks them with an ellipsis', () => {
		expect(shortenPathStart('mentor-rdf/src/rdf/tests/cases/sparql', 20)).toBe('…/tests/cases/sparql');
	});

	it('drops only as many leading segments as necessary', () => {
		expect(shortenPathStart('mentor-rdf/src/rdf/tests/cases/sparql', 30)).toBe('…/src/rdf/tests/cases/sparql');
	});

	it('truncates mid-segment when the last segment alone exceeds the budget', () => {
		expect(shortenPathStart('a/very-long-single-folder-name', 10)).toBe('…lder-name');
	});

	it('never exceeds the budget', () => {
		const path = 'mentor-rdf/src/rdf/tests/cases/sparql/deeply/nested';

		for (let maxLength = 1; maxLength <= path.length; maxLength++) {
			expect(shortenPathStart(path, maxLength).length).toBeLessThanOrEqual(maxLength);
		}
	});

	it('returns an empty string for a non-positive budget', () => {
		expect(shortenPathStart('queries/dbpedia', 0)).toBe('');
	});

	it('returns an empty string unchanged', () => {
		expect(shortenPathStart('', 40)).toBe('');
	});
});

describe('getLocalPartOffset', () => {
	it.each([
		['a prefixed name', 'ex:Thing', 3],
		['an IRI reference with a hash namespace', '<http://example.org/ns#Thing>', 23],
		['an IRI reference with a slash namespace', '<http://example.org/ns/Thing>', 23],
		['an absolute IRI in an RDF/XML attribute', 'http://example.org/ns#Thing', 22],
		['an XML entity reference', '&ex;Thing', 4],
		['a fragment reference', '#Thing', 1],
		['a relative IRI reference', '<Thing>', 1],
		['a relative RDF/XML attribute value', 'Thing', 0],
	])('finds the local part in %s', (_description, text, expected) => {
		expect(getLocalPartOffset(text, 'Thing')).toBe(expected);
	});

	it('returns undefined for text that does not end with the local part', () => {
		expect(getLocalPartOffset('ex:Other', 'Thing')).toBeUndefined();
	});

	it('returns undefined when the local part is only a suffix of a longer name', () => {
		expect(getLocalPartOffset('ex:MyThing', 'Thing')).toBeUndefined();
	});

	it('returns undefined for an escaped local part', () => {
		expect(getLocalPartOffset('ex:a\\-b', 'a-b')).toBeUndefined();
	});

	it('returns undefined for an empty local part', () => {
		expect(getLocalPartOffset('<http://example.org/ns#>', '')).toBeUndefined();
	});
});

describe('getLocalPartFromLabel', () => {
	it('joins the words of a label in PascalCase for a class and in camelCase for a property', () => {
		expect(getLocalPartFromLabel('Apple tree', 'pascal')).toBe('AppleTree');
		expect(getLocalPartFromLabel('has part', 'camel')).toBe('hasPart');
		expect(getLocalPartFromLabel('Has part', 'camel')).toBe('hasPart');
	});

	it('separates the words at anything but letters and digits, and keeps the rest of each word', () => {
		expect(getLocalPartFromLabel('  DNA-sequence (raw) 2 ', 'pascal')).toBe('DNASequenceRaw2');
		expect(getLocalPartFromLabel('--', 'pascal')).toBe('');
	});
});
