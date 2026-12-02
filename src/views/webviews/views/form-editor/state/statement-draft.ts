import { StatementValue } from '@src/services/editing/statement-value';
import { Literal, NamedNode } from '@rdfjs/types';
import { RDF } from '@faubulous/mentor-rdf/ontologies';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { PredicateData, TermData } from '../form-editor-model';
import { LiteralAnnotation } from './literal-annotation';
import { ValueInputTarget } from './value-input-target';
import { ListItemValue, RowValue } from './row-value';

/**
 * A statement as a row edits it: the IRI of its predicate and its values, written ones kept by
 * their anchor and typed ones as terms. Immutable: every change returns a new draft.
 */
export class StatementDraft {
	/**
	 * The draft of a row for a new statement.
	 */
	static readonly EMPTY = new StatementDraft(undefined, []);

	/**
	 * Create a draft.
	 * @param predicate The IRI of the predicate, until one is chosen `undefined`.
	 * @param values The values, in order.
	 */
	constructor(readonly predicate: string | undefined, readonly values: readonly RowValue[]) { }

	/**
	 * The draft of a property as the document writes it.
	 * @param property The property.
	 * @returns The draft.
	 */
	static fromProperty(property: PredicateData): StatementDraft {
		const predicate = property.predicate.term.termType === 'NamedNode' ? property.predicate.term.value : undefined;

		return new StatementDraft(predicate, property.values.map(view => ({ kind: 'written', view })));
	}

	/**
	 * Indicate whether a property can be edited in a row: its predicate is written in the
	 * document, and every value has the anchor it is kept by.
	 * @param property The property.
	 * @returns `true` when the row can be edited.
	 */
	static canEdit(property: PredicateData): boolean {
		return property.predicate.editable && property.predicate.term.termType === 'NamedNode' && property.values.every(view => view.anchor !== undefined);
	}

	/**
	 * Whether the draft states a statement: it has a predicate and at least one value.
	 */
	get isComplete(): boolean {
		return this.predicate !== undefined && this._writtenValues.length > 0;
	}

	/**
	 * The values the draft writes: all but the new blank nodes no type was chosen for yet.
	 */
	private get _writtenValues(): readonly RowValue[] {
		return this.values.filter(value => !_isUntypedNode(value));
	}

	/**
	 * Choose the predicate.
	 * @param predicate The IRI of the predicate.
	 * @returns The draft with the predicate.
	 */
	withPredicate(predicate: string): StatementDraft {
		return new StatementDraft(predicate, this.values);
	}

	/**
	 * Add a value after the others.
	 * @param term The term of the value.
	 * @returns The draft with the value.
	 */
	withValueAppended(term: TermData['term']): StatementDraft {
		return this.withValueInserted(term, this.values.length);
	}

	/**
	 * Add a value before the value at a place, or after the others.
	 * @param term The term of the value.
	 * @param at The index the value has afterwards; after the others when it is past them.
	 * @returns The draft with the value.
	 */
	withValueInserted(term: TermData['term'], at: number): StatementDraft {
		return this._withValueAt({ kind: 'term', term }, at);
	}

	/**
	 * Put a term typed for a new value where it goes: into a gap among the values, in the place of
	 * the value it was edited from, or after the values.
	 * @param term The term.
	 * @param target Where it goes; after the values when absent.
	 * @returns The draft with the term.
	 */
	withValuePlaced(term: NamedNode, target: ValueInputTarget | undefined): StatementDraft {
		if (target?.kind === 'replace') {
			return this.withValueReplaced(target.index, term);
		}

		return this.withValueInserted(term, target?.index ?? this.values.length);
	}

	/**
	 * Add a new blank node after the others, which is written once its type is chosen.
	 * @returns The draft with the node.
	 */
	withNodeAppended(): StatementDraft {
		return this.withNodeInserted(this.values.length);
	}

	/**
	 * Add a new blank node before the value at a place, or after the others; it is written once its
	 * type is chosen.
	 * @param at The index the node has afterwards; after the others when it is past them.
	 * @returns The draft with the node.
	 */
	withNodeInserted(at: number): StatementDraft {
		return this._withValueAt({ kind: 'term', term: RdfDataFactory.blankNode(), node: {} }, at);
	}

	/**
	 * Add a value at a place among the others.
	 * @param value The value.
	 * @param at The index the value has afterwards, kept within the values.
	 * @returns The draft with the value.
	 */
	private _withValueAt(value: RowValue, at: number): StatementDraft {
		const index = Math.max(0, Math.min(at, this.values.length));

		return new StatementDraft(this.predicate, [...this.values.slice(0, index), value, ...this.values.slice(index)]);
	}

	/**
	 * Choose the type of a new blank node, or take it back.
	 * @param index The index of the node among the values.
	 * @param type The type, or `undefined` for none.
	 * @returns The draft with the type, the draft itself when the value is no new blank node.
	 */
	withNodeType(index: number, type: NamedNode | undefined): StatementDraft {
		const value = this.values[index];

		if (value?.kind !== 'term' || !value.node) {
			return this;
		}

		return new StatementDraft(this.predicate, this.values.map((existing, position) => position === index ? { ...value, node: { type } } : existing));
	}

	/**
	 * Add a copy of a written value after it, as Duplicate does.
	 * @param index The index of the value.
	 * @returns The draft with the copy, the draft itself when the value is not written.
	 */
	withValueCopied(index: number): StatementDraft {
		const value = this.values[index];

		if (value?.kind !== 'written') {
			return this;
		}

		const copy: RowValue = { kind: 'term', term: RdfDataFactory.blankNode(), node: { copyOf: value.view } };

		return new StatementDraft(this.predicate, [...this.values.slice(0, index + 1), copy, ...this.values.slice(index + 1)]);
	}

	/**
	 * Mark the new blank nodes as sent in an edit, or as not, when the edit was refused.
	 * @param sent Whether an edit writing them is on its way.
	 * @returns The draft with the nodes marked.
	 */
	withNodesSent(sent: boolean): StatementDraft {
		return new StatementDraft(this.predicate, this.values.map(value => value.kind === 'term' && value.node ? { ...value, node: { ...value.node, sent } } : value));
	}

	/**
	 * Drop the new blank nodes no type was chosen for, as leaving the row does.
	 * @returns The draft without them.
	 */
	withoutUntypedNodes(): StatementDraft {
		return this.values.some(_isUntypedNode) ? new StatementDraft(this.predicate, this._writtenValues) : this;
	}

	/**
	 * Drop the literals whose text was emptied while they were edited, as leaving the row does; an
	 * empty literal the document writes stays.
	 * @returns The draft without them.
	 */
	withoutEmptiedLiterals(): StatementDraft {
		return this.values.some(_isEmptiedLiteral) ? new StatementDraft(this.predicate, this.values.filter(value => !_isEmptiedLiteral(value))) : this;
	}

	/**
	 * Add values after the others, as they are.
	 * @param values The values.
	 * @returns The draft with the values.
	 */
	withValuesAppended(values: readonly RowValue[]): StatementDraft {
		return new StatementDraft(this.predicate, [...this.values, ...values]);
	}

	/**
	 * Move a value to another place among the values, which changes their order only.
	 * @param from The index of the value.
	 * @param to The index the value has afterwards.
	 * @returns The draft with the value moved, the draft itself where it stays where it is.
	 */
	withValueMoved(from: number, to: number): StatementDraft {
		const value = this.values[from];

		if (!value || from === to || to < 0 || to >= this.values.length) {
			return this;
		}

		const values = this.values.filter((_, position) => position !== from);

		values.splice(to, 0, value);

		return new StatementDraft(this.predicate, values);
	}

	/**
	 * Give a list the document writes the items it is to be written with, in their order.
	 * @param index The index of the list among the values.
	 * @param items The items.
	 * @returns The draft with the items, the draft itself where the value is no written list.
	 */
	withListItems(index: number, items: readonly ListItemValue[]): StatementDraft {
		const value = this.values[index];

		if (value?.kind !== 'written' || !value.view.collection) {
			return this;
		}

		return new StatementDraft(this.predicate, this.values.map((current, position) => position === index ? { kind: 'written', view: value.view, items } : current));
	}

	/**
	 * Remove a value.
	 * @param index The index of the value.
	 * @returns The draft without the value.
	 */
	withoutValue(index: number): StatementDraft {
		return this.withoutValues([index]);
	}

	/**
	 * Remove several values at once, as removing a selection of values does.
	 * @param indexes The indexes of the values.
	 * @returns The draft without the values.
	 */
	withoutValues(indexes: readonly number[]): StatementDraft {
		const removed = new Set(indexes);

		return new StatementDraft(this.predicate, this.values.filter((_, position) => !removed.has(position)));
	}

	/**
	 * Change the text of a literal value, keeping its language tag or datatype. Typing the text
	 * of the written value again restores the written value.
	 * @param index The index of the value.
	 * @param text The text.
	 * @returns The draft with the text, the draft itself when the value is no literal.
	 */
	withLiteralText(index: number, text: string): StatementDraft {
		const value = this.values[index];
		const term = value ? _termOf(value) : undefined;

		if (!value || term?.termType !== 'Literal') {
			return this;
		}

		return this._withTerm(index, value, RdfDataFactory.literal(text, _tagOf(term)));
	}

	/**
	 * Give a literal value another language tag or datatype, keeping its text. Giving it the
	 * annotation of the written value again restores the written value.
	 * @param index The index of the value.
	 * @param annotation The language tag, or the IRI of the datatype; neither for plain text.
	 * @returns The draft with the annotation, the draft itself when the value is no literal.
	 */
	withLiteralAnnotation(index: number, annotation: LiteralAnnotation): StatementDraft {
		const value = this.values[index];
		const term = value ? _termOf(value) : undefined;

		if (!value || term?.termType !== 'Literal') {
			return this;
		}

		const direction = annotation.language && annotation.language.toLowerCase() === term.language ? term.direction : undefined;
		const languageOrDatatype = annotation.language
			? (direction ? { language: annotation.language, direction } : annotation.language)
			: (annotation.datatype ? RdfDataFactory.namedNode(annotation.datatype) : undefined);

		return this._withTerm(index, value, RdfDataFactory.literal(term.value, languageOrDatatype));
	}

	/**
	 * Put another term in the place of a value, as a literal turned into the resource its text
	 * names. The written value is restored when the term equals it again.
	 * @param index The index of the value.
	 * @param term The term.
	 * @returns The draft with the term, the draft itself when there is no such value.
	 */
	withValueReplaced(index: number, term: NamedNode | Literal): StatementDraft {
		const value = this.values[index];

		return value ? this._withTerm(index, value, term) : this;
	}

	/**
	 * Put a changed literal, or the term it turned into, in the place of a value. The written value
	 * is restored when the term equals it again.
	 * @param index The index of the value.
	 * @param value The value.
	 * @param term The changed term.
	 * @returns The draft with the term.
	 */
	private _withTerm(index: number, value: RowValue, term: NamedNode | Literal): StatementDraft {
		const original = value.kind === 'written' ? value.view : value.replaces;
		const next: RowValue = original?.term.equals(term)
			? { kind: 'written', view: original }
			: { kind: 'term', term, replaces: original };

		return new StatementDraft(this.predicate, this.values.map((existing, position) => position === index ? next : existing));
	}

	/**
	 * Carry the draft over to the statement as the document writes it now, after an edit was
	 * applied: a value the document writes now is kept by its new anchor, found by its term, or for
	 * a blank node, whose identifier the document gives anew, by its place among the blank nodes. A
	 * value the document no longer writes becomes a term to be written again. A new blank node stays
	 * as it is until an edit writing it was sent, and then counts among the blank nodes. The items of
	 * a list are written as soon as they are edited, so a list takes the items the document writes.
	 * @param stored The statement as the document writes it now.
	 * @returns The draft against that statement.
	 */
	rebasedOnto(stored: StatementDraft): StatementDraft {
		const available = stored.values.flatMap(value => value.kind === 'written' ? [value.view] : []);
		const used = new Set<TermData>();
		let blankNodes = 0;

		const values = this.values.map((value): RowValue => {
			if (value.kind === 'term' && value.node && !value.node.sent) {
				return value;
			}

			const term = _termOf(value);
			const match = term.termType === 'BlankNode'
				? available.filter(view => view.term.termType === 'BlankNode')[blankNodes++]
				: available.find(view => !used.has(view) && view.term.equals(term));

			if (match && !used.has(match)) {
				used.add(match);

				return { kind: 'written', view: match };
			}

			return value.kind === 'term' && value.node ? { ...value, node: { ...value.node, sent: false } } : { kind: 'term', term };
		});

		return new StatementDraft(stored.predicate ?? this.predicate, values);
	}

	/**
	 * Indicate whether another draft states the same values in the same order.
	 * @param other The other draft.
	 * @returns `true` for the same values.
	 */
	hasSameValues(other: StatementDraft): boolean {
		const values = this._writtenValues;
		const others = other._writtenValues;

		return values.length === others.length && values.every((value, index) => _sameValue(value, others[index]));
	}

	/**
	 * The values as the edit contract states them: written ones by their anchor, typed ones as terms,
	 * new blank nodes with their type, copies by the anchor of the value they copy, and a list whose
	 * items are edited as a new list of them, its written items by their anchor; a new blank node
	 * without a type is left out.
	 * @returns The values.
	 * @throws {Error} If a written value has no anchor, which a row that can be edited never has.
	 */
	toStatementValues(): StatementValue[] {
		return this._writtenValues.map((value): StatementValue => {
			if (value.kind === 'term' && value.node?.copyOf?.anchor !== undefined) {
				return { kind: 'copy', anchor: value.node.copyOf.anchor };
			}

			if (value.kind === 'term' && value.node?.type) {
				return { kind: 'node', statements: [{ predicate: RDF.type, values: [{ kind: 'term', term: value.node.type }] }] };
			}

			if (value.kind === 'term') {
				return { kind: 'term', term: value.term };
			}

			if (value.items) {
				return { kind: 'list', items: value.items.map(_listItemValueOf) };
			}

			return { kind: 'existing', anchor: _anchorOf(value.view) };
		});
	}
}

/**
 * Indicate whether a value is a new blank node no type was chosen for yet, which a copy of a
 * written value is not.
 * @param value The value.
 * @returns `true` for such a node.
 */
function _isUntypedNode(value: RowValue): boolean {
	return value.kind === 'term' && value.node !== undefined && value.node.type === undefined && value.node.copyOf === undefined;
}

/**
 * Indicate whether a value is a literal whose text was emptied while it was edited.
 * @param value The value.
 * @returns `true` for such a literal.
 */
function _isEmptiedLiteral(value: RowValue): boolean {
	return value.kind === 'term' && value.term.termType === 'Literal' && value.term.value === '';
}

/**
 * The term a value stands for.
 * @param value The value.
 * @returns The term.
 */
function _termOf(value: RowValue): TermData['term'] {
	return value.kind === 'written' ? value.view.term : value.term;
}

/**
 * The language tag, with its direction, or the datatype of a literal, as the data factory takes it.
 * @param literal The literal.
 * @returns The language tag or the datatype.
 */
function _tagOf(literal: Literal): string | { language: string; direction: 'ltr' | 'rtl' } | Literal['datatype'] {
	if (!literal.language) {
		return literal.datatype;
	}

	return literal.direction ? { language: literal.language, direction: literal.direction } : literal.language;
}

/**
 * Indicate whether two values are the same: the same written value, or equal terms.
 * @param first The first value.
 * @param second The second value.
 * @returns `true` for the same value.
 */
function _sameValue(first: RowValue, second: RowValue | undefined): boolean {
	if (!second || first.kind !== second.kind) {
		return false;
	}

	if (first.kind === 'written' && second.kind === 'written') {
		return first.view.anchor === second.view.anchor && _sameItems(first.items, second.items);
	}

	return _termOf(first).equals(_termOf(second));
}

/**
 * Indicate whether two lists are to be written with the same items: none edited in either, or the
 * same items in the same order.
 * @param first The items of the first list, if they are edited.
 * @param second The items of the second list, if they are edited.
 * @returns `true` for the same items.
 */
function _sameItems(first: readonly ListItemValue[] | undefined, second: readonly ListItemValue[] | undefined): boolean {
	if (!first || !second) {
		return first === second;
	}

	return first.length === second.length && first.every((item, index) => {
		const other = second[index];

		return item.kind === 'written' ? other.kind === 'written' && other.view.anchor === item.view.anchor : other.kind === 'term' && other.term.equals(item.term);
	});
}

/**
 * An item of a list as the edit contract states it: a written item by its anchor, a new one as a
 * term.
 * @param item The item.
 * @returns The value.
 */
function _listItemValueOf(item: ListItemValue): StatementValue {
	return item.kind === 'written' ? { kind: 'existing', anchor: _anchorOf(item.view) } : { kind: 'term', term: item.term };
}

/**
 * The anchor a written value or item is kept by.
 * @param view The value or item.
 * @returns The anchor.
 * @throws {Error} If it has no anchor, which a value of a row that can be edited never lacks.
 */
function _anchorOf(view: TermData): number {
	if (view.anchor === undefined) {
		throw new Error('A written value without an anchor cannot be kept.');
	}

	return view.anchor;
}
