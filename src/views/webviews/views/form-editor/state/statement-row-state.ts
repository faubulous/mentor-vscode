import { Literal, NamedNode } from '@rdfjs/types';
import { TermData } from '../form-editor-model';
import { TermProblem } from '../services/statement/term-problem';
import { LiteralAnnotation } from './literal-annotation';
import { ValueInputTarget } from './value-input-target';
import { ListItemValue } from './row-value';
import { RowRejection } from './row-rejection';
import { StatementDraft } from './statement-draft';

/**
 * The state of one statement row while it is edited: the statement as stored and as edited, the
 * text of the predicate field and of the field a new value is typed into with the target the text
 * goes to, why the last thing typed could not be read, and why the row was last not written.
 * Immutable: every transition returns the next state.
 */
export class StatementRowState {
	/**
	 * Create a state.
	 * @param stored The statement as the document writes it.
	 * @param draft The statement as edited.
	 * @param predicateText The text of the predicate field.
	 * @param pendingText The text typed for a new value.
	 * @param problem Why the last thing typed could not be read.
	 * @param rejection Why the row was last not written, until it is dismissed or written again.
	 * @param pendingTarget Where the text typed for a new value goes; after the values when absent.
	 */
	constructor(
		readonly stored: StatementDraft,
		readonly draft: StatementDraft,
		readonly predicateText: string,
		readonly pendingText = '',
		readonly problem?: TermProblem,
		readonly rejection?: RowRejection,
		readonly pendingTarget?: ValueInputTarget
	) { }

	/**
	 * The state of a row showing a statement as stored.
	 * @param stored The statement.
	 * @param predicateText How the predicate is written.
	 * @returns The state.
	 */
	static of(stored: StatementDraft, predicateText: string): StatementRowState {
		return new StatementRowState(stored, stored, predicateText);
	}

	/**
	 * Whether the values differ from the stored ones.
	 */
	get valuesChanged(): boolean {
		return !this.draft.hasSameValues(this.stored);
	}

	/**
	 * Whether anything was typed that is not stored yet.
	 */
	get dirty(): boolean {
		return this.valuesChanged || this.draft.predicate !== this.stored.predicate || this.pendingText.trim() !== '';
	}

	/**
	 * Replace the text of the predicate field.
	 * @param text The text.
	 * @returns The next state.
	 */
	withPredicateText(text: string): StatementRowState {
		return new StatementRowState(this.stored, this.draft, text, this.pendingText, undefined, this.rejection, this.pendingTarget);
	}

	/**
	 * Take the predicate the predicate field names.
	 * @param iri The IRI of the predicate.
	 * @returns The next state.
	 */
	withPredicate(iri: string): StatementRowState {
		return new StatementRowState(this.stored, this.draft.withPredicate(iri), this.predicateText, this.pendingText, undefined, this.rejection, this.pendingTarget);
	}

	/**
	 * Replace the text typed for a new value, and where it goes.
	 * @param text The text.
	 * @param target Where the text goes; the target it had when absent.
	 * @returns The next state.
	 */
	withPendingText(text: string, target: ValueInputTarget | undefined = this.pendingTarget): StatementRowState {
		return new StatementRowState(this.stored, this.draft, this.predicateText, text, undefined, this.rejection, target);
	}

	/**
	 * Add a value after the others, and empty the field of a new value.
	 * @param term The term.
	 * @returns The next state.
	 */
	withValueAppended(term: TermData['term']): StatementRowState {
		return new StatementRowState(this.stored, this.draft.withValueAppended(term), this.predicateText, '', undefined, this.rejection);
	}

	/**
	 * Put the term the text typed for a new value reads as where the text goes, and empty the field.
	 * @param term The term.
	 * @returns The next state.
	 */
	withPendingTaken(term: NamedNode): StatementRowState {
		return new StatementRowState(this.stored, this.draft.withValuePlaced(term, this.pendingTarget), this.predicateText, '', undefined, this.rejection);
	}

	/**
	 * Empty the field of a new value and forget where its text went, as giving up the edit of a
	 * value in place does; with `removeEdited` the value edited in place goes too, as taking its
	 * emptied text does.
	 * @param removeEdited Whether the value edited in place is removed.
	 * @returns The next state.
	 */
	withPendingCleared(removeEdited = false): StatementRowState {
		const target = this.pendingTarget;
		const draft = removeEdited && target?.kind === 'replace' ? this.draft.withoutValue(target.index) : this.draft;

		return new StatementRowState(this.stored, draft, this.predicateText, '', undefined, this.rejection);
	}

	/**
	 * Change the text of a literal value.
	 * @param index The index of the value.
	 * @param text The text.
	 * @returns The next state.
	 */
	withLiteralText(index: number, text: string): StatementRowState {
		return this.withDraft(this.draft.withLiteralText(index, text));
	}

	/**
	 * Give a literal value another language tag or datatype.
	 * @param index The index of the value.
	 * @param annotation The annotation.
	 * @returns The next state.
	 */
	withLiteralAnnotation(index: number, annotation: LiteralAnnotation): StatementRowState {
		return this.withDraft(this.draft.withLiteralAnnotation(index, annotation));
	}

	/**
	 * Put another term in the place of a value.
	 * @param index The index of the value.
	 * @param term The term.
	 * @returns The next state.
	 */
	withValueReplaced(index: number, term: NamedNode | Literal): StatementRowState {
		return this.withDraft(this.draft.withValueReplaced(index, term));
	}

	/**
	 * Remove a value.
	 * @param index The index of the value.
	 * @returns The next state.
	 */
	withoutValue(index: number): StatementRowState {
		return this.withDraft(this.draft.withoutValue(index));
	}

	/**
	 * Remove several values at once.
	 * @param indexes The indexes of the values.
	 * @returns The next state.
	 */
	withoutValues(indexes: readonly number[]): StatementRowState {
		return this.withDraft(this.draft.withoutValues(indexes));
	}

	/**
	 * Give a list the document writes the items it is to be written with.
	 * @param index The index of the list among the values.
	 * @param items The items.
	 * @returns The next state.
	 */
	withListItems(index: number, items: readonly ListItemValue[]): StatementRowState {
		return this.withDraft(this.draft.withListItems(index, items));
	}

	/**
	 * Move values to another place among the values, together in their order.
	 * @param from The indexes of the values.
	 * @param to The index the first of them has afterwards.
	 * @returns The next state.
	 */
	withValuesMoved(from: readonly number[], to: number): StatementRowState {
		return this.withDraft(this.draft.withValuesMoved(from, to));
	}

	/**
	 * Replace the edited statement, as leaving the row with values that cannot be written does.
	 * @param draft The statement.
	 * @returns The next state.
	 */
	withDraft(draft: StatementDraft): StatementRowState {
		return new StatementRowState(this.stored, draft, this.predicateText, this.pendingText, this.problem, this.rejection, this.pendingTarget);
	}

	/**
	 * Carry what was typed over to the statement as the document writes it now.
	 * @param stored The statement as the document writes it now.
	 * @param predicateText How its predicate is written, which replaces the text of the predicate
	 * field when the stored predicate changed.
	 * @returns The next state.
	 */
	rebasedOnto(stored: StatementDraft, predicateText: string): StatementRowState {
		const text = stored.predicate !== this.stored.predicate ? predicateText : this.predicateText;

		return new StatementRowState(stored, this.draft.rebasedOnto(stored), text, this.pendingText, this.problem, this.rejection, this.pendingTarget);
	}

	/**
	 * Show why the last thing typed could not be read.
	 * @param problem The reason.
	 * @returns The next state.
	 */
	withProblem(problem: TermProblem): StatementRowState {
		return new StatementRowState(this.stored, this.draft, this.predicateText, this.pendingText, problem, this.rejection, this.pendingTarget);
	}

	/**
	 * Show why the row was not written, or stop showing it.
	 * @param rejection The reason, or `undefined` to remove it.
	 * @returns The next state.
	 */
	withRejection(rejection: RowRejection | undefined): StatementRowState {
		return new StatementRowState(this.stored, this.draft, this.predicateText, this.pendingText, this.problem, rejection, this.pendingTarget);
	}
}
