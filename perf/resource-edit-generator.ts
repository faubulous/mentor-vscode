import * as rdfjs from '@rdfjs/types';
import { Store } from '@faubulous/mentor-rdf';
import { DataFactory } from 'rdf-data-factory';

const factory = new DataFactory();

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const SKOS = 'http://www.w3.org/2004/02/skos/core#';
const PERF = 'http://example.org/perf/';

/**
 * The kind of resource an edit changes.
 */
export type ResourceEditKind = 'class' | 'concept' | 'instance' | 'retype';

/**
 * A change of one resource's statements in one document graph.
 */
export interface ResourceEdit {
	/**
	 * The kind of the edit.
	 */
	kind: ResourceEditKind;

	/**
	 * The statements the edit adds.
	 */
	added: rdfjs.Quad[];

	/**
	 * The statements the edit removes.
	 */
	removed: rdfjs.Quad[];
}

/**
 * Generates typical edits of one resource in a document of the SHACL corpus
 * (a class, a concept or an instance; or an instance that gets a second type)
 * and applies them to the store, as a reload of the document would.
 */
export class ResourceEditGenerator {
	/**
	 * The kinds of edits, used in turn.
	 */
	static readonly KINDS: ResourceEditKind[] = ['class', 'concept', 'instance', 'retype'];

	private readonly _graph: rdfjs.NamedNode;

	/**
	 * Creates a generator for a document.
	 * @param _store The store.
	 * @param graphUri The graph of the document.
	 * @param _namespace The namespace of the document's resources.
	 * @param _resourceCount The number of resources of each kind to choose from.
	 */
	constructor(private readonly _store: Store, graphUri: string, private readonly _namespace: string, private readonly _resourceCount: number) {
		this._graph = factory.namedNode(graphUri);
	}

	/**
	 * Creates the edit of a round: the kind rotates, the resource varies.
	 * @param round The round.
	 * @returns The edit; nothing is applied yet.
	 */
	create(round: number): ResourceEdit {
		const kind = ResourceEditGenerator.KINDS[round % ResourceEditGenerator.KINDS.length];
		const index = 1 + (round * 7919) % (this._resourceCount - 1);

		switch (kind) {
			case 'class': {
				return this._editClass(index);
			}
			case 'concept': {
				return this._editConcept(index);
			}
			case 'instance': {
				return this._editInstance(index);
			}
			default: {
				return this._retypeInstance(index);
			}
		}
	}

	/**
	 * Applies an edit to the store.
	 * @param edit The edit.
	 */
	apply(edit: ResourceEdit): void {
		edit.removed.forEach(quad => this._store.delete(quad));
		edit.added.forEach(quad => this._store.add(quad));
	}

	/**
	 * Returns the edit that undoes an edit.
	 * @param edit The edit.
	 * @returns The inverse edit.
	 */
	invert(edit: ResourceEdit): ResourceEdit {
		return { kind: edit.kind, added: edit.removed, removed: edit.added };
	}

	/**
	 * A class gets a new label, loses its comment and gains `rdfs:isDefinedBy`.
	 */
	private _editClass(index: number): ResourceEdit {
		const subject = factory.namedNode(`${this._namespace}Class${index}`);

		return {
			kind: 'class',
			removed: [...this._find(subject, RDFS + 'label'), ...this._find(subject, RDFS + 'comment')],
			added: [
				this._quad(subject, RDFS + 'label', factory.literal(`Class ${index} edited`, 'en')),
				this._quad(subject, RDFS + 'isDefinedBy', factory.namedNode(this._namespace))
			]
		};
	}

	/**
	 * A concept gets a new preferred label and loses its definition.
	 */
	private _editConcept(index: number): ResourceEdit {
		const subject = factory.namedNode(`${this._namespace}Concept${index}`);

		return {
			kind: 'concept',
			removed: [...this._find(subject, SKOS + 'prefLabel'), ...this._find(subject, SKOS + 'definition')],
			added: [this._quad(subject, SKOS + 'prefLabel', factory.literal(`Concept ${index} edited`, 'en'))]
		};
	}

	/**
	 * An instance gets a new label and value.
	 */
	private _editInstance(index: number): ResourceEdit {
		const subject = factory.namedNode(`${this._namespace}item${index}`);

		return {
			kind: 'instance',
			removed: [...this._find(subject, RDFS + 'label'), ...this._find(subject, PERF + 'value')],
			added: [
				this._quad(subject, RDFS + 'label', factory.literal(`Item ${index} edited`, 'en')),
				this._quad(subject, PERF + 'value', factory.literal(`${index + 1}`, factory.namedNode('http://www.w3.org/2001/XMLSchema#integer')))
			]
		};
	}

	/**
	 * An instance is also typed as a concept, which makes it a target of the taxonomy shapes.
	 */
	private _retypeInstance(index: number): ResourceEdit {
		const subject = factory.namedNode(`${this._namespace}item${index}`);

		return {
			kind: 'retype',
			removed: [],
			added: [this._quad(subject, RDF + 'type', factory.namedNode(SKOS + 'Concept'))]
		};
	}

	/**
	 * Returns the statements of a subject and predicate in the document graph.
	 */
	private _find(subject: rdfjs.NamedNode, predicate: string): rdfjs.Quad[] {
		return [...this._store.matchQuads(subject, factory.namedNode(predicate), null, this._graph)];
	}

	/**
	 * Creates a statement in the document graph.
	 */
	private _quad(subject: rdfjs.NamedNode, predicate: string, object: rdfjs.Quad_Object): rdfjs.Quad {
		return factory.quad(subject, factory.namedNode(predicate), object, this._graph);
	}
}
