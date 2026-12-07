import { BlankNode, NamedNode } from '@rdfjs/types';
import { RDF } from '@faubulous/mentor-rdf/ontologies';
import { EditOperation } from '@src/services/editing/edit-operation';
import { ResourceCardBodyData, ResourceCardHeaderData } from '../form-editor-model';

/**
 * Where a new resource is described: before which resource of the document, and before which run
 * of the comments above it; at the end of the document where no resource is given.
 */
export type NewResourcePosition = Pick<Extract<EditOperation, { op: 'addResource' }>, 'before' | 'run'>;

/**
 * A resource the form shows as a card before the document describes it: the card of a resource
 * inserted between the cards, or of the resource describing the document, started in the header.
 * The resource is described where it goes once its type row is written.
 */
export interface ResourceDraft {
	/**
	 * The IRI the resource is described under.
	 */
	subject: NamedNode;

	/**
	 * Where the resource is described.
	 */
	position: NewResourcePosition;
}

/**
 * The operations of an edit, with the write of the types of a draft resource turned into the
 * description of the resource with them, where it goes: the document holds no statement about the
 * resource to add the types to.
 * @param operations The operations of the edit.
 * @param draft The draft.
 * @returns The operations, or `undefined` where none writes the types of the draft.
 */
export function describeResourceDraft(operations: readonly EditOperation[], draft: ResourceDraft): EditOperation[] | undefined {
	let described = false;

	const result = operations.map((operation): EditOperation => {
		if (operation.op !== 'setValues' || operation.predicate !== RDF.type || !operation.subject.equals(draft.subject)) {
			return operation;
		}

		described = true;

		return { op: 'addResource', subject: draft.subject, types: _typesOf(operation.values), ...draft.position };
	});

	return described ? result : undefined;
}

/**
 * The header of the card of a draft resource: the resource under its IRI, without a type, a label
 * or a usage yet.
 * @param subject The IRI of the resource.
 * @param label The name the card shows until the resource has a label.
 * @returns The header.
 */
export function getDraftCardHeader(subject: NamedNode, label: string): ResourceCardHeaderData {
	return { subject, label, hasLabel: false, iconName: 'mentor-rdf-individual', types: [], usageCount: 0 };
}

/**
 * The statements of the card of a draft resource: none, so its card shows its type row only.
 * @param subject The resource.
 * @returns The statements.
 */
export function getDraftCardBody(subject: NamedNode | BlankNode): ResourceCardBodyData {
	return { subject, predicates: [] };
}

/**
 * The types among the values written for the type row of a draft.
 * @param values The values.
 * @returns The IRIs among them.
 */
function _typesOf(values: Extract<EditOperation, { op: 'setValues' }>['values']): NamedNode[] {
	const types: NamedNode[] = [];

	for (const value of values) {
		if (value.kind === 'term' && value.term.termType === 'NamedNode') {
			types.push(value.term);
		}
	}

	return types;
}
