import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import { OWL, RDF, RDFS, SKOS, Store, _OWL, _RDFS, _SH, _SKOS, _XSD } from '@faubulous/mentor-rdf';
import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { ResolvingDocumentContextOptions, createResolvingDocumentContext, createTurtleDocument, readTurtleQuadContexts } from '@src/utilities/mocks/factories';
import { termToString } from 'rdf-string';
import { ResourceIndex, findCardResource } from './resource-index';
import { ResourceIndexBuilder } from './resource-index-builder';
import { ResourceViewBuilder } from './resource-view-builder';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

const EX = 'http://example.org/';
const NAMESPACES = { ex: EX, rdfs: _RDFS, owl: _OWL, sh: _SH, skos: _SKOS, xsd: _XSD };
const PREAMBLE = Object.entries(NAMESPACES).map(([prefix, iri]) => `@prefix ${prefix}: <${iri}> .\n`).join('');

/**
 * Build the index of a Turtle body written after the prefix declarations.
 */
function indexOf(body: string, options: ResolvingDocumentContextOptions = {}): ResourceIndex {
	const context = createResolvingDocumentContext({ namespaces: NAMESPACES, ...options });

	return new ResourceIndexBuilder(readTurtleQuadContexts(PREAMBLE + body), context).build();
}

/**
 * Build the index of a Turtle body as the form editor builds it for an open document, whose
 * blank nodes the parser names by where they are written.
 */
function documentIndexOf(body: string): ResourceIndex {
	const document = createTurtleDocument('file:///workspace/test.ttl', RdfSyntax.Turtle);

	document.parse(PREAMBLE + body);

	return new ResourceIndexBuilder(document.getQuadContexts(), createResolvingDocumentContext({ namespaces: NAMESPACES })).build();
}

/**
 * The blank node resources of an index, in document order.
 */
function blankNodesOf(index: ResourceIndex): string[] {
	return Array.from(index.entries.values()).filter(entry => entry.term.termType === 'BlankNode').map(entry => entry.term.value);
}

describe('ResourceIndexBuilder', () => {
	it('lists subjects in document order', () => {
		const index = indexOf('ex:Zebra a ex:Animal .\nex:Ant a ex:Animal .\nex:Moose a ex:Animal .\n');

		expect(index.listItems.map(listItem => listItem.subject)).toEqual([
			RdfDataFactory.namedNode(`${EX}Zebra`),
			RdfDataFactory.namedNode(`${EX}Ant`),
			RdfDataFactory.namedNode(`${EX}Moose`)
		]);
	});

	it('groups the statements of a subject written as separate blocks', () => {
		const index = indexOf('ex:Thing a ex:Class .\nex:Other a ex:Class .\nex:Thing ex:label "second block" .\n');

		expect(index.entries.get(`${EX}Thing`)?.quads).toHaveLength(2);
		expect(index.listItems).toHaveLength(2);
	});

	it('keeps duplicate statements distinguishable', () => {
		const index = indexOf('ex:Thing ex:note "same" , "same" .\n');

		expect(index.entries.get(`${EX}Thing`)?.quads).toHaveLength(2);
	});

	it('treats an anonymous blank node used once as an object as nested', () => {
		const index = indexOf('ex:Shape sh:property [ sh:path ex:name ; sh:minCount 1 ] .\n');
		const nested = Array.from(index.entries.values()).filter(entry => entry.nested);

		expect(nested).toHaveLength(1);
		expect(index.listItems).toHaveLength(1);
		expect(index.listItems[0].subject).toEqual(RdfDataFactory.namedNode(`${EX}Shape`));
	});

	it('treats a labelled blank node as a top level resource', () => {
		const index = indexOf('ex:Thing ex:related _:node .\n_:node ex:label "I stand alone" .\n');

		expect(index.listItems.map(listItem => listItem.subject.termType)).toContain('BlankNode');
	});

	it('counts how often a blank node is referred to', () => {
		const index = indexOf('_:shared a owl:Class .\nex:A rdfs:subClassOf _:shared .\nex:B rdfs:subClassOf _:shared .\n');
		const shared = index.listItems.find(listItem => listItem.subject.termType === 'BlankNode')!;

		expect(index.referenceCounts.get(termToString(shared.subject))).toBe(2);
	});

	it('counts the properties, not the values', () => {
		const index = indexOf('ex:Thing ex:note "a" , "b" , "c" ;\n    ex:other "x" .\n');

		expect(index.listItems[0].propertyCount).toBe(2);
	});

	it('prefers a resolved label over the local part', () => {
		const index = indexOf('ex:Thing a ex:Class .\n', { labels: { [`${EX}Thing`]: 'A Nice Thing' } });

		expect(index.listItems[0].label).toBe('A Nice Thing');
	});

	it('falls back to the prefixed name when no label is defined', () => {
		const index = indexOf('ex:Thing a ex:Class .\n');

		expect(index.listItems[0].label).toBe('ex:Thing');
		expect(index.listItems[0].prefixedName).toBe('ex:Thing');
	});

	it('falls back to the local part of an IRI without a declared prefix', () => {
		const index = indexOf('<http://other.org/vocab#Thing> a ex:Class .\n');

		expect(index.listItems[0].label).toBe('Thing');
		expect(index.listItems[0].prefixedName).toBeUndefined();
	});

	it('describes a list item only with what the document states', () => {
		const stated = indexOf('ex:Thing a ex:Class ; rdfs:comment "Stated." .\n', { predicates: { label: [], description: [RDFS.comment] } });
		const stored = indexOf('ex:Thing a ex:Class .\n', { descriptions: { [`${EX}Thing`]: 'From the store.' } });

		expect(stated.listItems[0].description).toBe('Stated.');
		expect(stored.listItems[0].description).toBeUndefined();
	});

	it('tells whether the document labels a resource', () => {
		const index = indexOf('ex:A a ex:Class ; rdfs:label "A" .\nex:B a ex:Class .\n', { predicates: { label: [RDFS.label], description: [] } });

		expect(index.listItems.map(listItem => listItem.hasLabel)).toEqual([true, false]);
	});

	it('names the types of a resource and the one it is shown by, passing over owl:NamedIndividual', () => {
		const index = indexOf('ex:A a owl:Class , rdfs:Class .\nex:B a owl:NamedIndividual , skos:Concept .\nex:C ex:p "x" .\n');
		const [a, b, c] = index.listItems;

		expect(a.typeIri).toBe(OWL.Class);
		expect(a.typeLabel).toBe('owl:Class');
		expect(b.typeIri).toBe(SKOS.Concept);
		expect(b.typeLabel).toBe('skos:Concept');
		expect(c.typeIri).toBeUndefined();
	});

	it('marks a resource with the icon of the kind of thing it is', () => {
		const index = indexOf('ex:onto a owl:Ontology .\nex:scheme a skos:ConceptScheme .\nex:thing ex:p "x" .\n');

		expect(index.listItems.map(listItem => listItem.iconName)).toEqual(['mentor-rdf-ontology', 'mentor-rdf-concept-scheme', 'mentor-rdf-individual']);
	});

	it('lists the declared namespaces in the order the document declares them', () => {
		const index = indexOf('ex:A a ex:Class .\nex:B a ex:Class .\n');

		// The prefixes are declared out of the order of the alphabet.
		expect(index.namespaces.map(namespace => namespace.prefix)).toEqual(['ex', 'rdfs', 'owl', 'sh', 'skos', 'xsd']);
	});

	it('keeps the list nodes of a collection out of the resource list', () => {
		const index = indexOf('ex:Thing ex:steps ( ex:a ex:b ex:c ) .\n');

		expect(index.listItems).toHaveLength(1);
		expect(index.collectionNodes.size).toBe(3);
		expect(index.collections.size).toBe(1);
	});

	it('reads the items of a collection in order', () => {
		const index = indexOf('ex:Thing ex:steps ( ex:a "b" [ ex:p "c" ] ) .\n');
		const [items] = Array.from(index.collections.values());

		expect(items.map(item => item.term.termType)).toEqual(['NamedNode', 'Literal', 'BlankNode']);
	});
});

describe('ResourceIndexBuilder comments', () => {
	it('carries the runs of comments above a resource on its list item', () => {
		const index = indexOf(`
			# About the file.

			# The thing itself.
			# Written over two lines.
			ex:Thing a ex:Class .
		`);

		expect(index.listItems[0].comments).toEqual([['About the file.'], ['The thing itself.', 'Written over two lines.']]);
	});

	it('keeps the comments closing a document apart from the last resource', () => {
		const index = indexOf(`
			ex:Thing a ex:Class .

			# That is all.
			# Really.

			# Postscript.
		`);

		expect(index.listItems[0].comments).toBeUndefined();
		expect(index.trailingComments).toEqual([['That is all.', 'Really.'], ['Postscript.']]);
	});

	it('leaves a resource without comments unmarked', () => {
		const index = indexOf('ex:Thing a ex:Class .\n');

		expect(index.listItems[0].comments).toBeUndefined();
		expect(index.trailingComments).toEqual([]);
	});
});

describe('ResourceIndexBuilder on an open document', () => {
	it('keeps the blank nodes of the resources when an anonymous node is added before them', () => {
		const before = blankNodesOf(documentIndexOf('ex:s ex:p [ ex:q 1 ] .\nex:t ex:p [ ex:q [ ex:r 2 ] ] .\n[ ex:p 3 ] .\n'));
		const after = blankNodesOf(documentIndexOf('ex:a ex:p [ ex:q 0 ] .\nex:s ex:p [ ex:q 1 ] .\nex:t ex:p [ ex:q [ ex:r 2 ] ] .\n[ ex:p 3 ] .\n'));

		expect(before).toHaveLength(4);
		expect(after.slice(1)).toEqual(before);
	});

	it('tells the anonymous values of a resource apart by their predicate and their place', () => {
		const nodes = blankNodesOf(documentIndexOf('ex:s ex:p [ ex:q 1 ], [ ex:q 2 ] ; ex:r [ ex:q 3 ] .\n'));

		expect(new Set(nodes).size).toBe(3);
	});

	it('keeps the label of a labelled blank node', () => {
		const [labelled] = blankNodesOf(documentIndexOf('_:x ex:p 2 .\n'));

		expect(labelled).toMatch(/_x$/);
	});

	it('finds the card a resource is shown in: its own, or that of the resource it is written in', () => {
		const index = documentIndexOf('ex:s ex:p [ ex:q [ ex:r 1 ] ] ; ex:l ( [ ex:q 2 ] ) .\n_:x ex:p 2 .\n');
		const owner = RdfDataFactory.namedNode(`${EX}s`);
		const nested = Array.from(index.entries.values()).filter(entry => entry.nested).map(entry => entry.term);
		const labelled = index.listItems[1].subject;

		expect(nested.length).toBeGreaterThan(2);
		expect(nested.map(term => findCardResource(index, term))).toEqual(nested.map(() => owner));
		expect(findCardResource(index, labelled)).toEqual(labelled);
		expect(findCardResource(index, RdfDataFactory.blankNode('unknown'))).toBeUndefined();
	});
});

/**
 * A store of two graphs: a vocabulary that defines a class with a blank node and a list, and another
 * graph that states a label of its own about a blank node of the same name.
 */
function storeOf(): Store {
	const store = new Store();

	store.loadTurtle(`${PREAMBLE}
		ex:Tree a owl:Class ;
			rdfs:label "Tree"@en ;
			rdfs:comment "A woody plant."@en ;
			rdfs:subClassOf [ a owl:Restriction ; owl:onProperty ex:hasLeaf ] ;
			owl:oneOf ( ex:Oak ex:Birch ) .
	`, 'http://example.org/vocabulary', false);
	store.loadTurtle(`${PREAMBLE}
		ex:Tree rdfs:label "Tree"@en .
	`, 'http://example.org/copy', false);

	return store;
}

describe('ResourceIndexBuilder.fromStore', () => {
	const context = createResolvingDocumentContext({ namespaces: NAMESPACES });

	it('indexes what the store states about a resource as a document would state it, each statement once', () => {
		const index = ResourceIndexBuilder.fromStore(storeOf(), RdfDataFactory.namedNode(`${EX}Tree`), context)!;
		const entry = index.entries.get(`${EX}Tree`)!;

		expect(index.listItems.map(listItem => listItem.subject.value)).toEqual([`${EX}Tree`]);
		expect(entry.quads.map(quad => quad.predicate.value)).toEqual([RDF.type, RDFS.label, RDFS.comment, RDFS.subClassOf, OWL.oneOf]);
	});

	it('nests the blank nodes the resource refers to and collapses its lists', () => {
		const index = ResourceIndexBuilder.fromStore(storeOf(), RdfDataFactory.namedNode(`${EX}Tree`), context)!;
		const cardBody = new ResourceViewBuilder(index, context).buildCardBody(index.entries.get(`${EX}Tree`)!);
		const valueOf = (predicate: string) => cardBody.predicates.find(property => property.predicate.term.value === predicate)!.values[0];

		expect(valueOf(RDFS.subClassOf).nested?.propertyCount).toBe(2);
		expect(valueOf(OWL.oneOf).collection?.items.map(item => item.term.value)).toEqual([`${EX}Oak`, `${EX}Birch`]);
	});

	it('gives values that cannot be edited and have no place in a text', () => {
		const index = ResourceIndexBuilder.fromStore(storeOf(), RdfDataFactory.namedNode(`${EX}Tree`), context)!;
		const cardBody = new ResourceViewBuilder(index, context).buildCardBody(index.entries.get(`${EX}Tree`)!);
		const values = cardBody.predicates.flatMap(property => [property.predicate, ...property.values]);

		expect(values.every(view => !view.editable && view.anchor === undefined)).toBe(true);
		expect(index.listItems[0].position).toBeUndefined();
	});

	it('indexes nothing for a resource the store states nothing about', () => {
		expect(ResourceIndexBuilder.fromStore(storeOf(), RdfDataFactory.namedNode(`${EX}Unknown`), context)).toBeUndefined();
	});
});
