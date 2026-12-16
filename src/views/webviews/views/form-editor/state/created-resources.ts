import { BlankNode, NamedNode } from '@rdfjs/types';
import { termToString } from 'rdf-string';

/**
 * The resources the form created while it is open: a resource described from the card of a draft
 * once its type is written, and a blank node written with its type. Their cards offer the
 * properties resources of their types commonly have as placeholder rows, until the card is
 * collapsed or the form is opened anew. It also keeps the placeholder rows dismissed on each card.
 */
export class CreatedResources {
	/**
	 * The predicates of the placeholder rows dismissed on the card of each resource, by the key of
	 * the resource.
	 */
	private readonly _dismissed = new Map<string, Set<string>>();

	/**
	 * Remember a resource the form created.
	 * @param resource The resource.
	 */
	add(resource: NamedNode | BlankNode): void {
		const key = termToString(resource);

		if (!this._dismissed.has(key)) {
			this._dismissed.set(key, new Set());
		}
	}

	/**
	 * Indicate whether the form created a resource and its card was not collapsed since.
	 * @param resource The resource.
	 * @returns `true` where it did.
	 */
	has(resource: NamedNode | BlankNode): boolean {
		return this._dismissed.has(termToString(resource));
	}

	/**
	 * Forget a resource, as its card collapses: its card offers no placeholder rows any more.
	 * @param resource The resource.
	 */
	forget(resource: NamedNode | BlankNode): void {
		this._dismissed.delete(termToString(resource));
	}

	/**
	 * Dismiss the placeholder row of a predicate on the card of a resource.
	 * @param resource The resource.
	 * @param predicate The IRI of the predicate.
	 */
	dismiss(resource: NamedNode | BlankNode, predicate: string): void {
		this._dismissed.get(termToString(resource))?.add(predicate);
	}

	/**
	 * Indicate whether the placeholder row of a predicate was dismissed on the card of a resource.
	 * @param resource The resource.
	 * @param predicate The IRI of the predicate.
	 * @returns `true` where it was.
	 */
	isDismissed(resource: NamedNode | BlankNode, predicate: string): boolean {
		return this._dismissed.get(termToString(resource))?.has(predicate) === true;
	}
}
