import { OwlReasoner, Store, _OWL, _RDFS, _XSD } from '@faubulous/mentor-rdf';
import { ITokenizedDocumentContext } from '@src/services/document/document-context.interface';
import { ResourceIndex } from '@src/services/resource/resource-index';
import { ResourceIndexBuilder } from '@src/services/resource/resource-index-builder';
import { StoreIconResolver } from '@src/services/vocabulary/store-icon-resolver';
import { ManchesterSyntaxService } from '@src/services/vocabulary/manchester-syntax-service';
import { TermCatalogueService } from '@src/services/vocabulary/term-catalogue-service';
import { createResolvingDocumentContext, readTurtleQuadContexts } from './factories';

/**
 * The namespace of the entities of the Manchester fixtures.
 */
export const MANCHESTER_EX = 'http://example.org/';

/**
 * The prefixes the documents of the Manchester fixtures declare.
 */
export const MANCHESTER_NAMESPACES: Record<string, string> = { ex: MANCHESTER_EX, owl: _OWL, rdfs: _RDFS, xsd: _XSD };

/**
 * The graph the document of a Manchester fixture is loaded into.
 */
const GRAPH = 'http://example.org/document';

/**
 * The entities of the Manchester fixtures: pizzas, their toppings and calories, and two classes
 * that share a label.
 */
const VOCABULARY = `
	ex:Pizza a owl:Class .
	ex:Food a owl:Class .
	ex:Cheese a owl:Class .
	ex:Tomato a owl:Class .
	ex:Twin1 a owl:Class .
	ex:Twin2 a owl:Class .
	ex:hasTopping a owl:ObjectProperty .
	ex:hasCalories a owl:DatatypeProperty .
	ex:margherita a owl:NamedIndividual .
`;

/**
 * The labels of the entities of the Manchester fixtures, as the document context resolves them.
 */
const LABELS: Record<string, string> = {
	[`${MANCHESTER_EX}Pizza`]: 'Pizza',
	[`${MANCHESTER_EX}Food`]: 'Food',
	[`${MANCHESTER_EX}Cheese`]: 'Cheese',
	[`${MANCHESTER_EX}Tomato`]: 'Tomato',
	[`${MANCHESTER_EX}Twin1`]: 'Twin',
	[`${MANCHESTER_EX}Twin2`]: 'Twin',
	[`${MANCHESTER_EX}hasTopping`]: 'has topping',
	[`${MANCHESTER_EX}hasCalories`]: 'calories',
	[`${MANCHESTER_EX}margherita`]: 'Margherita'
};

/**
 * A document of the Manchester fixtures, loaded into a store with the entities of the fixtures.
 */
export interface ManchesterFixture {
	/**
	 * The text of the document.
	 */
	text: string;

	/**
	 * The store the document is loaded into.
	 */
	store: Store;

	/**
	 * The document.
	 */
	context: ITokenizedDocumentContext;

	/**
	 * The resources of the document.
	 */
	index: ResourceIndex;

	/**
	 * Reads and writes the Manchester syntax over the store.
	 */
	service: ManchesterSyntaxService;
}

/**
 * Create a document of pizzas for the Manchester syntax: the statements of a Turtle body, after
 * the prefixes of the fixtures and the entities they name, in a store and indexed, with a service
 * that names entities by the labels of the fixtures.
 * @param body The Turtle body.
 * @returns The fixture.
 */
export function createManchesterFixture(body = ''): ManchesterFixture {
	const preamble = Object.entries(MANCHESTER_NAMESPACES).map(([prefix, iri]) => `@prefix ${prefix}: <${iri}> .\n`).join('');
	const text = `${preamble}${VOCABULARY}${body}`;
	const store = new Store(new OwlReasoner());

	store.loadTurtle(text, GRAPH, false);

	const context = { ...createResolvingDocumentContext({ namespaces: MANCHESTER_NAMESPACES, labels: LABELS }), graphs: [GRAPH] } as ITokenizedDocumentContext;
	const index = new ResourceIndexBuilder(readTurtleQuadContexts(text), context).build();
	const catalogue = { getTermIris: () => new Set<string>() } as unknown as TermCatalogueService;

	return { text, store, context, index, service: new ManchesterSyntaxService(store, catalogue, new StoreIconResolver(store)) };
}
