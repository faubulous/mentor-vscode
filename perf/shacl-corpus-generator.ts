import { CorpusGenerator } from './corpus-generator';

/**
 * The namespace of the classes that instance data is typed with and that the
 * synthetic shapes target, shared by every generated document.
 */
const VOCABULARY_NAMESPACE = 'http://example.org/perf/';

/**
 * The number of distinct classes instances are spread over: instance `k` is
 * typed with `ex:Class{k % 1000}`, so a synthetic shapes graph of `n` node
 * shapes targets the instances of `n` of these classes.
 */
const INSTANCE_CLASS_COUNT = 1000;

/**
 * The approximate number of triples a generated term contributes.
 */
const TRIPLES_PER_CLASS = 4;
const TRIPLES_PER_CONCEPT = 5;
const TRIPLES_PER_INSTANCE = 4;

/**
 * The size bands of a generated workspace, as shares of 20 files: 14 small,
 * 5 medium and 1 large file, with sizes in triples.
 */
const WORKSPACE_SIZE_BANDS = [
	{ fileShare: 14, minimumTriples: 200, maximumTriples: 1000 },
	{ fileShare: 5, minimumTriples: 1000, maximumTriples: 5000 },
	{ fileShare: 1, minimumTriples: 5000, maximumTriples: 20000 }
];

/**
 * The size of the one large vocabulary in a generated workspace, in triples.
 */
const WORKSPACE_VOCABULARY_TRIPLES = 50000;

/**
 * The kinds of generated documents: an OWL ontology, a SKOS taxonomy, instance
 * data, or a third of each.
 */
export type ShaclDocumentKind = 'ontology' | 'taxonomy' | 'instances' | 'mixed';

const WORKSPACE_DOCUMENT_KINDS: ShaclDocumentKind[] = ['ontology', 'taxonomy', 'instances', 'mixed'];

/**
 * Generates reproducible inputs for the SHACL validation timings: Turtle
 * documents that the bundled shape presets and synthetic shapes find targets
 * in, workspaces of such documents in mixed sizes, and synthetic shapes graphs.
 * Ontologies come from {@link CorpusGenerator}; taxonomies and instance data are
 * generated here, with about one in ten terms violating a shape.
 */
export class ShaclCorpusGenerator {
	private readonly _corpusGenerator: CorpusGenerator;

	/**
	 * @param seed The seed of the pseudo-random generator of the ontologies.
	 */
	constructor(seed = 1) {
		this._corpusGenerator = new CorpusGenerator(seed);
	}

	/**
	 * Generates a Turtle document of about the given number of triples.
	 * @param tripleCount The approximate number of triples.
	 * @param kind The kind of the document.
	 * @param documentIndex A number that gives the document its own namespace.
	 * @returns The Turtle text.
	 */
	generateDocument(tripleCount: number, kind: ShaclDocumentKind, documentIndex: number): string {
		const namespace = `http://example.org/perf/document/${documentIndex}/`;

		if (kind === 'ontology') {
			return this._corpusGenerator.generateOntologyTurtle(Math.ceil(tripleCount / TRIPLES_PER_CLASS), namespace);
		}

		if (kind === 'taxonomy') {
			return this._generateTaxonomyTurtle(Math.ceil(tripleCount / TRIPLES_PER_CONCEPT), namespace);
		}

		if (kind === 'instances') {
			return this._generateInstanceTurtle(Math.ceil(tripleCount / TRIPLES_PER_INSTANCE), namespace);
		}

		const partTriples = tripleCount / 3;

		return [
			this._corpusGenerator.generateOntologyTurtle(Math.ceil(partTriples / TRIPLES_PER_CLASS), namespace),
			this._generateTaxonomyTurtle(Math.ceil(partTriples / TRIPLES_PER_CONCEPT), namespace),
			this._generateInstanceTurtle(Math.ceil(partTriples / TRIPLES_PER_INSTANCE), namespace)
		].join('\n');
	}

	/**
	 * Generates a workspace of documents in mixed sizes and kinds: per 20 files
	 * 14 small (200-1,000 triples), 5 medium (1,000-5,000) and 1 large
	 * (5,000-20,000) file, plus one ontology of 50,000 triples as the last file.
	 * @param fileCount The number of files, including the large vocabulary.
	 * @param rootUri The folder URI the file URIs are placed under.
	 * @returns A map of file URI to Turtle text, in generation order.
	 */
	generateWorkspace(fileCount: number, rootUri = 'file:///perf/workspace'): Map<string, string> {
		const files = new Map<string, string>();

		for (let index = 0; index < fileCount - 1; index++) {
			const kind = WORKSPACE_DOCUMENT_KINDS[index % WORKSPACE_DOCUMENT_KINDS.length];

			files.set(`${rootUri}/${kind}-${index}.ttl`, this.generateDocument(this._getWorkspaceFileSize(index), kind, index));
		}

		files.set(`${rootUri}/vocabulary.ttl`, this.generateDocument(WORKSPACE_VOCABULARY_TRIPLES, 'ontology', fileCount));

		return files;
	}

	/**
	 * Generates a shapes graph of node shapes that each target one class of the
	 * instance data and hold three property shapes: `sh:minCount` on the label,
	 * `sh:datatype` on the value and `sh:class` on the related instance.
	 * @param shapeCount The number of node shapes, at most 1,000.
	 * @returns The Turtle text.
	 */
	generateShapesTurtle(shapeCount: number): string {
		const lines = [
			`@prefix ex: <${VOCABULARY_NAMESPACE}> .`,
			'@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .',
			'@prefix sh: <http://www.w3.org/ns/shacl#> .',
			'@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .',
			''
		];

		for (let index = 0; index < shapeCount; index++) {
			lines.push(`ex:Class${index}Shape a sh:NodeShape ;`);
			lines.push(`\tsh:targetClass ex:Class${index % INSTANCE_CLASS_COUNT} ;`);
			lines.push('\tsh:property [ sh:path rdfs:label ; sh:minCount 1 ] ,');
			lines.push('\t\t[ sh:path ex:value ; sh:datatype xsd:integer ] ,');
			lines.push(`\t\t[ sh:path ex:related ; sh:class ex:Class${(index + 1) % INSTANCE_CLASS_COUNT} ] .`);
			lines.push('');
		}

		return lines.join('\n');
	}

	/**
	 * Returns the size of a workspace file from its size band; the position in
	 * the band follows the golden ratio sequence, so sizes spread evenly.
	 * @param index The index of the file.
	 * @returns The approximate number of triples.
	 */
	private _getWorkspaceFileSize(index: number): number {
		const bandTotal = WORKSPACE_SIZE_BANDS.reduce((sum, band) => sum + band.fileShare, 0);
		const fraction = (index * 0.6180339887) % 1;

		let position = index % bandTotal;

		for (const band of WORKSPACE_SIZE_BANDS) {
			if (position < band.fileShare) {
				return Math.round(band.minimumTriples + fraction * (band.maximumTriples - band.minimumTriples));
			}

			position -= band.fileShare;
		}

		return WORKSPACE_SIZE_BANDS[0].minimumTriples;
	}

	/**
	 * Generates a SKOS taxonomy: one concept scheme and a tree of concepts with a
	 * preferred label, a definition (missing on every tenth) and a scheme.
	 * @param conceptCount The number of concepts.
	 * @param namespace The namespace of the concepts.
	 * @returns The Turtle text.
	 */
	private _generateTaxonomyTurtle(conceptCount: number, namespace: string): string {
		const lines = [
			`@prefix data: <${namespace}> .`,
			'@prefix skos: <http://www.w3.org/2004/02/skos/core#> .',
			'',
			'data:Scheme a skos:ConceptScheme ;',
			'\tskos:prefLabel "Scheme"@en ;',
			'\tskos:definition "The concepts of the document."@en .',
			''
		];

		for (let index = 0; index < conceptCount; index++) {
			lines.push(`data:Concept${index} a skos:Concept ;`);
			lines.push(`\tskos:prefLabel "Concept ${index}"@en ;`);

			if (index % 10 !== 9) {
				lines.push(`\tskos:definition "The concept number ${index}."@en ;`);
			}

			lines.push('\tskos:inScheme data:Scheme ;');
			lines.push(`\tskos:broader data:Concept${Math.floor(index / 2)} .`);
			lines.push('');
		}

		return lines.join('\n');
	}

	/**
	 * Generates instance data: each instance has a label (missing on every
	 * tenth), an integer value (a string on every seventh) and a link to the
	 * next instance, whose class is the one the synthetic shapes expect.
	 * @param instanceCount The number of instances.
	 * @param namespace The namespace of the instances.
	 * @returns The Turtle text.
	 */
	private _generateInstanceTurtle(instanceCount: number, namespace: string): string {
		const lines = [
			`@prefix data: <${namespace}> .`,
			`@prefix ex: <${VOCABULARY_NAMESPACE}> .`,
			'@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .',
			''
		];

		for (let index = 0; index < instanceCount; index++) {
			lines.push(`data:item${index} a ex:Class${index % INSTANCE_CLASS_COUNT} ;`);

			if (index % 10 !== 9) {
				lines.push(`\trdfs:label "Item ${index}"@en ;`);
			}

			lines.push(index % 7 === 6 ? `\tex:value "${index}" ;` : `\tex:value ${index} ;`);
			lines.push(`\tex:related data:item${index + 1} .`);
			lines.push('');
		}

		return lines.join('\n');
	}
}
