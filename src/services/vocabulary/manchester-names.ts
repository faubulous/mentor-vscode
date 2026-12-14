import { OWL, RDFS, Store, _XSD } from '@faubulous/mentor-rdf';
import { ManchesterEntityKind, ManchesterEntityResolver, ManchesterName, ManchesterNameResolution } from '@faubulous/mentor-rdf-parsers';
import { ManchesterClassExpressionSerializer } from '@faubulous/mentor-rdf-serializers';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { getIriFromPrefixedName, getPrefixedName } from '@src/utilities/prefixed-name';
import { isInstanceOf } from '@src/utilities/store-statements';
import { ManchesterLabelQuoting } from './manchester-label-quoting';

/**
 * The types that make an entity of each kind, checked in this order, so a class that is also
 * typed as an individual is named as a class.
 */
const KIND_TYPES: readonly [ManchesterEntityKind, readonly string[]][] = [
	['class', [OWL.Class, RDFS.Class]],
	['datatype', [RDFS.Datatype]],
	['objectProperty', [
		OWL.ObjectProperty,
		OWL.TransitiveProperty,
		OWL.SymmetricProperty,
		OWL.AsymmetricProperty,
		OWL.ReflexiveProperty,
		OWL.IrreflexiveProperty,
		OWL.InverseFunctionalProperty
	]],
	['dataProperty', [OWL.DatatypeProperty]],
	['individual', [OWL.NamedIndividual]]
];

/**
 * The names of entities in the Manchester syntax as one document sees them: an entity is named by
 * its label, as the cards show it, where no other entity of the workspace has the same label, else
 * by its prefixed name, else by its IRI; a name is read back the same way. The labels are read
 * once, for the terms of the workspace and the IRIs the document uses, so a name read back is
 * found among the names written.
 */
export class ManchesterNames implements ManchesterEntityResolver {
	private readonly _serializer = new ManchesterClassExpressionSerializer();

	/**
	 * The IRIs each label names.
	 */
	private readonly _iris = new Map<string, Set<string>>();

	/**
	 * The label of each IRI read.
	 */
	private readonly _labels = new Map<string, string>();

	/**
	 * The kind of each entity asked for.
	 */
	private readonly _kinds = new Map<string, ManchesterEntityKind | undefined>();

	/**
	 * Quotes the labels of several words of a shown text, built once it is asked for, with the
	 * number of labels it was built for, as asking for names may read more.
	 */
	private _quoting?: { quoting: ManchesterLabelQuoting; labels: number };

	/**
	 * Read the labels of the terms of the workspace and the IRIs a document uses.
	 * @param _context The document, which tells the labels and prefixes.
	 * @param _store The store, which tells the kinds of entities.
	 * @param termIris The IRIs of the terms of the workspace.
	 */
	constructor(private readonly _context: IDocumentContext, private readonly _store: Store, termIris: Iterable<string>) {
		for (const iri of termIris) {
			this._index(iri);
		}

		for (const quad of _store.matchAll(_context.graphs, null, null, null, false)) {
			for (const term of [quad.subject, quad.predicate, quad.object]) {
				if (term.termType === 'NamedNode') {
					this._index(term.value);
				}
			}
		}
	}

	/**
	 * The name an entity is written by: its label where it names nothing else, quoted where it is
	 * not one simple name; else its prefixed name; else its IRI in angle brackets.
	 * @param iri The IRI of the entity.
	 * @returns The name.
	 */
	nameOf(iri: string): string {
		const label = this._index(iri);
		const prefixedName = getPrefixedName(this._context.namespaces, iri);

		if (label && label === prefixedName) {
			return prefixedName;
		}

		if (label && this._iris.get(label)?.size === 1) {
			return this._serializer.quoteName(label);
		}

		return prefixedName ?? `<${iri}>`;
	}

	/**
	 * The name an entity is shown by where the text tells which entity each of its names stands
	 * for: its label, quoted where it is not one simple name, even where it names other entities
	 * too; else its name as {@link nameOf} writes it.
	 * @param iri The IRI of the entity.
	 * @returns The name.
	 */
	labelNameOf(iri: string): string {
		const label = this._index(iri);
		const prefixedName = getPrefixedName(this._context.namespaces, iri);

		return label && label !== prefixedName ? this._serializer.quoteName(label) : this.nameOf(iri);
	}

	/**
	 * Quotes the labels of several words that a text shows without quotes, as the form editor shows
	 * them, before the text is read.
	 * @returns The quoting.
	 */
	get labelQuoting(): ManchesterLabelQuoting {
		if (this._quoting?.labels !== this._iris.size) {
			this._quoting = { quoting: new ManchesterLabelQuoting(this._iris.keys()), labels: this._iris.size };
		}

		return this._quoting.quoting;
	}

	/**
	 * A resolver of the same names that tells no kinds, so any name stands where a class is
	 * expected, as in a row of resources that takes no class expressions.
	 * @returns The resolver.
	 */
	withoutKinds(): ManchesterEntityResolver {
		return { resolve: name => this.resolve(name), kindOf: () => undefined };
	}

	/**
	 * A resolver of the same names that first resolves the names a text tells the entities of, as
	 * the form editor tells those it showed or inserted, so a label that names several entities
	 * reads as the one it was shown for.
	 * @param bound The IRI each name of the text stands for, by name.
	 * @param kinds Whether the resolver tells the kinds of entities.
	 * @returns The resolver.
	 */
	withBoundNames(bound: Readonly<Record<string, string>>, kinds: boolean): ManchesterEntityResolver {
		return {
			resolve: name => Object.prototype.hasOwnProperty.call(bound, name.text) ? { iri: bound[name.text] } : this.resolve(name),
			kindOf: iri => kinds ? this.kindOf(iri) : undefined
		};
	}

	/**
	 * Resolve a name: a prefixed name by the prefixes of the document, and a label by the labels
	 * read, where a prefixed name whose prefix is not declared may be a label as well.
	 * @param name The name.
	 * @returns The resolution, or `undefined` where the name names nothing.
	 */
	resolve(name: ManchesterName): ManchesterNameResolution | undefined {
		if (name.form === 'prefixed') {
			const iri = getIriFromPrefixedName(this._context.namespaces, name.text);

			if (iri !== undefined) {
				return { iri };
			}
		}

		const iris = this._iris.get(name.text);

		if (!iris || iris.size === 0) {
			return undefined;
		}

		return iris.size === 1 ? { iri: [...iris][0] } : { ambiguous: [...iris] };
	}

	/**
	 * Tell the kind of an entity by its types in the store; a datatype of XSD is a datatype.
	 * @param iri The IRI of the entity.
	 * @returns The kind, or `undefined` where its types tell none.
	 */
	kindOf(iri: string): ManchesterEntityKind | undefined {
		if (!this._kinds.has(iri)) {
			this._kinds.set(iri, this._readKind(iri));
		}

		return this._kinds.get(iri);
	}

	/**
	 * Read the kind of an entity from the store.
	 * @param iri The IRI of the entity.
	 * @returns The kind, or `undefined`.
	 */
	private _readKind(iri: string): ManchesterEntityKind | undefined {
		if (iri.startsWith(_XSD) || iri === RDFS.Literal) {
			return 'datatype';
		}

		return KIND_TYPES.find(([, types]) => isInstanceOf(this._store, iri, types))?.[0];
	}

	/**
	 * Read the label of an IRI once and index the IRI by it.
	 * @param iri The IRI.
	 * @returns The label, or `undefined` where it has none.
	 */
	private _index(iri: string): string | undefined {
		if (this._labels.has(iri)) {
			return this._labels.get(iri) || undefined;
		}

		const label = this._context.getResourceLabel(iri).value;

		this._labels.set(iri, label);

		if (label) {
			let iris = this._iris.get(label);

			if (!iris) {
				iris = new Set();
				this._iris.set(label, iris);
			}

			iris.add(iri);
		}

		return label || undefined;
	}
}
