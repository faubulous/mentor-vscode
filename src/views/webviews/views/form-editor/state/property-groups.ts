import { PropertyGroupData } from '../form-editor-model';
import { PropertyPosition } from './property-position';

/**
 * The groups the rows of a card are sorted into, as the settings define them: a predicate goes to
 * the group that names its IRI, else to the group that names the longest namespace of it, an IRI
 * ending in `#` or `/` naming every predicate of that namespace, else to the group that names no
 * predicates, which takes the rest. Without such a group the rest come after all groups. The rows
 * keep the order of the document within their group, but for the predicates that lead it, such as
 * the label a card is titled by and the type.
 */
export class PropertyGroups {
	private readonly _exact = new Map<string, number>();

	private readonly _namespaces: { namespace: string; group: number }[] = [];

	private readonly _rest: number;

	/**
	 * Read the groups.
	 * @param groups The groups, in the order they are shown.
	 * @param _leading The IRIs of the predicates that lead their group, most leading first.
	 */
	constructor(groups: readonly PropertyGroupData[], private readonly _leading: readonly string[] = []) {
		const rest = groups.findIndex(group => group.predicates.length === 0);

		this._rest = rest < 0 ? groups.length : rest;

		groups.forEach((group, index) => {
			for (const predicate of group.predicates) {
				if (predicate.endsWith('#') || predicate.endsWith('/')) {
					this._namespaces.push({ namespace: predicate, group: index });
				} else if (!this._exact.has(predicate)) {
					this._exact.set(predicate, index);
				}
			}
		});

		this._namespaces.sort((first, second) => second.namespace.length - first.namespace.length);
	}

	/**
	 * The group of a predicate.
	 * @param predicate The IRI of the predicate.
	 * @returns The index of the group, which is the number of groups for a predicate no group takes.
	 */
	indexOf(predicate: string): number {
		return this._exact.get(predicate) ?? this._namespaces.find(entry => predicate.startsWith(entry.namespace))?.group ?? this._rest;
	}

	/**
	 * Indicate whether a predicate leads its group.
	 * @param predicate The IRI of the predicate.
	 * @returns `true` for a leading predicate.
	 */
	isLeading(predicate: string): boolean {
		return this._leading.includes(predicate);
	}

	/**
	 * Sort items by the groups of their predicates: the leading predicates first within their group,
	 * the others in the order they come.
	 * @param items The items, in the order of the document.
	 * @param predicateOf The IRI of the predicate of an item, or `undefined` for one of none, which
	 * goes with the rest.
	 * @returns The items, sorted.
	 */
	sort<T>(items: readonly T[], predicateOf: (item: T) => string | undefined): T[] {
		const keyed = items.map((item, index) => ({ item, index, ...this._keyOf(predicateOf(item)) }));

		keyed.sort((first, second) => first.group - second.group || first.rank - second.rank || first.index - second.index);

		return keyed.map(entry => entry.item);
	}

	/**
	 * Where a predicate the subject does not have yet is written so that it stands with its group:
	 * before the first predicate of its group where it leads it, else after the last one, else
	 * before the first predicate of a later group.
	 * @param predicate The IRI of the predicate.
	 * @param written The IRIs of the predicates the document writes for the subject, in its order.
	 * @returns The position, or `undefined` where the predicate goes after the others.
	 */
	positionOf(predicate: string, written: readonly string[]): PropertyPosition | undefined {
		const group = this.indexOf(predicate);
		const members = written.filter(candidate => this.indexOf(candidate) === group);
		const rank = this._keyOf(predicate).rank;
		const followed = members.find(candidate => this._keyOf(candidate).rank > rank);

		if (followed) {
			return { target: followed, placement: 'before' };
		}

		if (members.length > 0) {
			return { target: members[members.length - 1], placement: 'after' };
		}

		const later = written.find(candidate => this.indexOf(candidate) > group);

		return later ? { target: later, placement: 'before' } : undefined;
	}

	/**
	 * Where a position for a predicate is kept: where it stands next to a predicate of the same
	 * group; else the position of its group takes its place.
	 * @param predicate The IRI of the predicate.
	 * @param position The position asked for, if any.
	 * @param written The IRIs of the predicates the document writes for the subject, in its order.
	 * @returns The position, or `undefined` where the predicate goes after the others.
	 */
	resolvePosition(predicate: string, position: PropertyPosition | undefined, written: readonly string[]): PropertyPosition | undefined {
		if (position && this.indexOf(position.target) === this.indexOf(predicate)) {
			return position;
		}

		return this.positionOf(predicate, written);
	}

	/**
	 * The sort key of a predicate.
	 * @param predicate The IRI of the predicate, if any.
	 * @returns Its group, and its rank within the group: that of a leading predicate before the
	 * others.
	 */
	private _keyOf(predicate: string | undefined): { group: number; rank: number } {
		if (predicate === undefined) {
			return { group: this._rest, rank: this._leading.length };
		}

		const leading = this._leading.indexOf(predicate);

		return { group: this.indexOf(predicate), rank: leading < 0 ? this._leading.length : leading };
	}
}
