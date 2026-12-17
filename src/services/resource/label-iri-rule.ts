import { BlankNode, NamedNode } from '@rdfjs/types';
import { OWL, RDF, RDFS } from '@faubulous/mentor-rdf/ontologies';
import { isPlainLocalName } from '@src/utilities/prefixed-name';
import { LocalPartCase, getLocalPartFromLabel } from '@src/utilities/uri';
import { ResourceCardHeaderData } from './resource-card-data';

/**
 * The local name a new resource is given until it is named.
 */
export const NEW_RESOURCE_NAME = 'NewResource';

/**
 * The local name of a new resource: `NewResource`, with the number that keeps it free after it.
 */
const NEW_RESOURCE_LOCAL_PART = new RegExp(`^${NEW_RESOURCE_NAME}\\d*$`);

/**
 * The end of the IRI of a new resource: its local name after a character no local name holds.
 */
const NEW_RESOURCE_IRI_END = new RegExp(`(?:^|[^\\w.-])${NEW_RESOURCE_NAME}\\d*$`);

/**
 * The types of a class, whose local part the label rule writes in PascalCase.
 */
const CLASS_TYPES: ReadonlySet<string> = new Set([OWL.Class, RDFS.Class]);

/**
 * The types of a property, whose local part the label rule writes in camelCase.
 */
const PROPERTY_TYPES: ReadonlySet<string> = new Set([
	RDF.Property,
	OWL.ObjectProperty,
	OWL.DatatypeProperty,
	OWL.AnnotationProperty,
	OWL.OntologyProperty,
	OWL.FunctionalProperty,
	OWL.InverseFunctionalProperty,
	OWL.TransitiveProperty,
	OWL.SymmetricProperty,
	OWL.AsymmetricProperty,
	OWL.ReflexiveProperty,
	OWL.IrreflexiveProperty
]);

/**
 * The label rule of the form editor: the IRI of a class or a property can be made from its label,
 * in PascalCase for a class and in camelCase for a property, in the namespace it has. The IRI of a
 * new resource, still `NewResource…`, follows its label by itself; an IRI already in use is only
 * offered the IRI its label gives, as it may be referenced where no rename reaches.
 */
export class LabelIriRule {
	/**
	 * The case the rule writes the local part of a resource in, by its types.
	 * @param types The IRIs of the types of the resource.
	 * @returns PascalCase for a class, camelCase for a property, or `undefined` for a resource the
	 * rule leaves alone.
	 */
	static caseOf(types: readonly string[]): LocalPartCase | undefined {
		if (types.some(type => CLASS_TYPES.has(type))) {
			return 'pascal';
		}

		return types.some(type => PROPERTY_TYPES.has(type)) ? 'camel' : undefined;
	}

	/**
	 * Whether a local part is that of a new resource that was not named yet.
	 * @param localPart The local part of the IRI of the resource.
	 * @returns `true` for `NewResource`, with or without a number after it.
	 */
	static isPlaceholder(localPart: string | undefined): boolean {
		return localPart !== undefined && NEW_RESOURCE_LOCAL_PART.test(localPart);
	}

	/**
	 * Whether a resource is a new one that was not named yet.
	 * @param resource The resource.
	 * @returns `true` for an IRI that ends in `NewResource`, with or without a number after it.
	 */
	static isPlaceholderResource(resource: NamedNode | BlankNode): boolean {
		return resource.termType === 'NamedNode' && NEW_RESOURCE_IRI_END.test(resource.value);
	}

	/**
	 * The IRI a label gives a resource: the local part made from the label, in the namespace of the
	 * IRI the resource has.
	 * @param iri The IRI of the resource.
	 * @param localPart The local part of that IRI.
	 * @param label The label.
	 * @param letterCase The case the local part is written in.
	 * @returns The IRI, or `undefined` where the label gives no local part that can be written as it
	 * is, or gives the one the resource has.
	 */
	static iriOf(iri: string, localPart: string, label: string, letterCase: LocalPartCase): string | undefined {
		const renamed = getLocalPartFromLabel(label, letterCase);

		if (renamed === '' || renamed === localPart || !isPlainLocalName(renamed) || !iri.endsWith(localPart)) {
			return undefined;
		}

		return iri.slice(0, iri.length - localPart.length) + renamed;
	}

	/**
	 * The IRI a label offers its resource to be renamed to: that of a class or property named by an
	 * IRI that is in use, whose label gives another one. A new resource is offered none, as its IRI
	 * follows its label by itself.
	 * @param resource The resource, as its card shows it.
	 * @param label The text of the label.
	 * @returns The IRI, or `undefined` for none.
	 */
	static offeredIriOf(resource: ResourceCardHeaderData, label: string): string | undefined {
		const { subject, localPart } = resource;
		const letterCase = LabelIriRule.caseOf(resource.types?.map(type => type.subject.value) ?? []);

		if (subject.termType !== 'NamedNode' || !localPart || !letterCase || LabelIriRule.isPlaceholder(localPart)) {
			return undefined;
		}

		return LabelIriRule.iriOf(subject.value, localPart, label, letterCase);
	}

	/**
	 * The name of an IRI in the namespace of a resource, as the form writes it: with the prefix the
	 * resource is written with, else in full.
	 * @param resource The resource, as its card shows it.
	 * @param iri The IRI.
	 * @returns The name.
	 */
	static nameOf(resource: ResourceCardHeaderData, iri: string): string {
		const { subject, prefixedName, localPart } = resource;

		if (!prefixedName || !localPart || !prefixedName.endsWith(localPart)) {
			return iri;
		}

		const namespace = subject.value.slice(0, subject.value.length - localPart.length);
		const prefix = prefixedName.slice(0, prefixedName.length - localPart.length);

		return iri.startsWith(namespace) ? prefix + iri.slice(namespace.length) : iri;
	}
}
