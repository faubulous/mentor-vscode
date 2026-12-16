import { BlankNode, NamedNode } from '@rdfjs/types';
import { termToString } from 'rdf-string';

/**
 * What the form keeps of the placeholder rows of a resource it created.
 */
interface CreatedResource {
	/**
	 * The predicates of the placeholder rows dismissed on the card.
	 */
	readonly dismissed: Set<string>;

	/**
	 * The predicates of the placeholder rows in the order the card first offered them.
	 */
	readonly slots: string[];
}

/**
 * The resources the form created while it is open: a resource described from the card of a draft
 * once its type is written, and a blank node written with its type. Their cards offer the
 * properties resources of their types commonly have as placeholder rows, until the card is
 * collapsed or the form is opened anew. It also keeps the placeholder rows dismissed on each card,
 * and the slots of the rows, so that a row keeps its place once its value is written.
 */
export class CreatedResources {
	/**
	 * What is kept of each resource, by its key.
	 */
	private readonly _resources = new Map<string, CreatedResource>();

	/**
	 * Remember a resource the form created.
	 * @param resource The resource.
	 */
	add(resource: NamedNode | BlankNode): void {
		const key = termToString(resource);

		if (!this._resources.has(key)) {
			this._resources.set(key, { dismissed: new Set(), slots: [] });
		}
	}

	/**
	 * Indicate whether the form created a resource and its card was not collapsed since.
	 * @param resource The resource.
	 * @returns `true` where it did.
	 */
	has(resource: NamedNode | BlankNode): boolean {
		return this._resources.has(termToString(resource));
	}

	/**
	 * Forget a resource, as its card collapses: its card offers no placeholder rows any more.
	 * @param resource The resource.
	 */
	forget(resource: NamedNode | BlankNode): void {
		this._resources.delete(termToString(resource));
	}

	/**
	 * Dismiss the placeholder row of a predicate on the card of a resource.
	 * @param resource The resource.
	 * @param predicate The IRI of the predicate.
	 */
	dismiss(resource: NamedNode | BlankNode, predicate: string): void {
		this._resources.get(termToString(resource))?.dismissed.add(predicate);
	}

	/**
	 * Indicate whether the placeholder row of a predicate was dismissed on the card of a resource.
	 * @param resource The resource.
	 * @param predicate The IRI of the predicate.
	 * @returns `true` where it was.
	 */
	isDismissed(resource: NamedNode | BlankNode, predicate: string): boolean {
		return this._resources.get(termToString(resource))?.dismissed.has(predicate) === true;
	}

	/**
	 * Give the placeholder rows offered on the card of a resource their slots: those of predicates
	 * not offered before follow the others.
	 * @param resource The resource.
	 * @param predicates The IRIs of the predicates of the rows, in the order they are offered.
	 */
	addSlots(resource: NamedNode | BlankNode, predicates: readonly string[]): void {
		const slots = this._resources.get(termToString(resource))?.slots;

		if (!slots) {
			return;
		}

		for (const predicate of predicates) {
			if (!slots.includes(predicate)) {
				slots.push(predicate);
			}
		}
	}

	/**
	 * Get the slots of the placeholder rows of a resource: the predicates of the rows in the order
	 * the card first offered them, whether their values are written or not.
	 * @param resource The resource.
	 * @returns The IRIs of the predicates; none for a resource the form did not create.
	 */
	getSlots(resource: NamedNode | BlankNode): readonly string[] {
		return this._resources.get(termToString(resource))?.slots ?? [];
	}
}
