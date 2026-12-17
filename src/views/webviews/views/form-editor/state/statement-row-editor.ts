import { EditOperation } from '@src/services/editing/edit-operation';
import { StatementValue } from '@src/services/editing/statement-value';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { ManchesterExpressionData, PredicateData, ResourceOptionData, TermData } from '../form-editor-model';
import { EditOutcome } from '../services/editing-host-service.interface';
import { LiteralDatatypes } from '@src/utilities/literal-datatypes';
import { IriReading } from '../services/statement/typed-term-reader';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { EditWriter } from './edit-writer';
import { IEditingController } from './editing-controller.interface';
import { LiteralAnnotation } from './literal-annotation';
import { ValueInputTarget } from './value-input-target';
import { PrefixProposal } from './prefix-proposal';
import { ListItemValue, RowValue } from './row-value';
import { StatementDraft } from './statement-draft';
import { PropertyPosition } from './property-position';
import { StatementRowData } from './statement-row-data';
import { StatementRowOwner } from './statement-row-owner';
import { StatementRowState } from './statement-row-state';

/**
 * The writes a row asked for that have not gone out yet.
 */
interface QueuedWrites {
	/**
	 * Whether the predicate field names a predicate to be written.
	 */
	predicate: boolean;

	/**
	 * Whether the values are to be written.
	 */
	values: boolean;

	/**
	 * Where the property is to be written among the properties of the subject.
	 */
	move?: PropertyPosition;

	/**
	 * A written value to be written before or after another written value of the row.
	 */
	valueMove?: { anchor: number; target: number; placement: 'before' | 'after' };
}

/**
 * A predicate picked from the options of the predicate field, which the field names by the text
 * it shows for it until something else is typed.
 */
interface PickedPredicate {
	/**
	 * The text the field shows for the predicate.
	 */
	text: string;

	/**
	 * The IRI of the predicate.
	 */
	iri: string;

	/**
	 * The label of the predicate, as the option showed it.
	 */
	label: string;
}

/**
 * Edits one statement row of a card and writes it: a changed predicate as soon as its field is
 * left, the values once the focus leaves the row or Enter is pressed in a literal. A literal whose
 * text its datatype does not take is not written, and goes back to the stored value when the row
 * is left. A row for a new statement is written once it has a predicate and a value; when the card
 * already shows its predicate, its values go into that row instead.
 *
 * The row hands its writes to the {@link IEditingController}, which asks for the operations only
 * when they can be sent, so they are built from the current version. Once an edit is applied, the
 * row waits for the property as the edit left it and carries what was typed meanwhile over to it.
 * A row that wrote a new predicate or a new statement claims the property of that predicate, so
 * the card keeps the row, and with it the focus, when the property arrives.
 *
 * The card hands the row its data while it renders, which re-renders the row; everything else the
 * row tells its subscribers.
 */
export class StatementRowEditor implements EditWriter {
	private readonly _listeners = new Set<() => void>();

	private _data: StatementRowData;

	private _state: StatementRowState;

	private _writes: QueuedWrites = { predicate: false, values: false };

	private _sending = false;

	private _awaitedVersion?: number;

	private _claimedPredicate?: string;

	private _submitted = false;

	private _retired = false;

	private _removed = false;

	private _unfitting?: { draft: StatementDraft; indexes: ReadonlySet<number> };

	private _pickedPredicate?: PickedPredicate;

	/**
	 * The text a value edited in place started with, its label, which taken as it is keeps the value.
	 */
	private _editedValueText?: string;

	/**
	 * The prefix each term picked from a picker is written with, where the document declares none
	 * for its namespace yet, by the IRI of the term; the edit that first writes one declares it.
	 */
	private readonly _proposedPrefixes = new Map<string, PrefixProposal>();

	/**
	 * Create the editor of a row.
	 * @param id The identifier of the row, unique within its card, which keys it while it lives.
	 * @param _editing Writes the row.
	 * @param _owner The rows of the card.
	 * @param data The data of the row.
	 */
	constructor(
		readonly id: number,
		private readonly _editing: IEditingController,
		private readonly _owner: StatementRowOwner,
		data: StatementRowData
	) {
		this._data = data;
		this._state = StatementRowState.of(_storedOf(data), data.predicateText);
	}

	/**
	 * The state of the row.
	 */
	get state(): StatementRowState {
		return this._state;
	}

	/**
	 * The property the row shows, or none for a row a new statement is typed into.
	 */
	get property(): PredicateData | undefined {
		return this._data.property;
	}

	/**
	 * Whether the row is one a new statement is typed into.
	 */
	get isNew(): boolean {
		return this._data.property === undefined;
	}

	/**
	 * Whether the row is waiting for a new statement: it is new and nothing was handed over from it.
	 */
	get isOpen(): boolean {
		return this.isNew && !this._submitted;
	}

	/**
	 * Whether the property of the row is being removed: its removal was asked for and not refused,
	 * so the row is gone before the edit is written.
	 */
	get isRemoved(): boolean {
		return this._removed && this._state.draft.values.length === 0 && this._state.rejection === undefined;
	}

	/**
	 * Whether the row is open for a new statement and nothing is typed into it.
	 */
	get isBlank(): boolean {
		return this.isOpen && this._state.predicateText.trim() === '' && this._state.draft.predicate === undefined && this._state.draft.values.length === 0;
	}

	/**
	 * The predicate a written edit is to make the row show, until the row shows it.
	 */
	get claimedPredicate(): string | undefined {
		return this._claimedPredicate;
	}

	get subject(): NamedNode | BlankNode {
		return this._data.subject;
	}

	get card(): NamedNode | BlankNode {
		return this._data.card;
	}

	get version(): number {
		return this._data.version;
	}

	get busy(): boolean {
		return this.wantsToWrite || this._sending || this._awaitedVersion !== undefined;
	}

	get ready(): boolean {
		return !this._data.stale && !this._sending && this._awaitedVersion === undefined;
	}

	get wantsToWrite(): boolean {
		return this._writes.predicate || this._writes.values || this._writes.move !== undefined || this._writes.valueMove !== undefined;
	}

	/**
	 * The indexes of the literals of the row whose text their datatype does not take.
	 */
	get unfittingLiterals(): ReadonlySet<number> {
		const draft = this._state.draft;

		if (this._unfitting?.draft !== draft) {
			this._unfitting = { draft, indexes: _unfittingLiteralsOf(draft) };
		}

		return this._unfitting.indexes;
	}

	/**
	 * Subscribe to the changes of the row.
	 * @param listener Invoked on every change.
	 * @returns A function that removes the subscription.
	 */
	subscribe(listener: () => void): () => void {
		this._listeners.add(listener);

		return () => this._listeners.delete(listener);
	}

	/**
	 * Take in the data of the row as the card renders. A changed property starts the row over from
	 * it when nothing typed is pending; otherwise what was typed is carried over to it. Called while
	 * the card renders, so it tells no subscriber: the row renders with the card.
	 * @param data The data.
	 */
	deliver(data: StatementRowData): void {
		const previous = this._data.property;

		this._data = data;

		if (this._awaitedVersion !== undefined && !data.stale && data.version >= this._awaitedVersion) {
			this._awaitedVersion = undefined;
		}

		if (data.property === previous) {
			return;
		}

		const stored = _storedOf(data);

		if (data.property && stored.predicate === this._claimedPredicate) {
			this._claimedPredicate = undefined;
			this._submitted = false;
		}

		const keep = this._state.dirty || this._sending || this._awaitedVersion !== undefined || this.wantsToWrite;

		// A property that comes back once nothing is pending, as an undo brings it, is shown again.
		if (!keep) {
			this._removed = false;
		}

		this._state = keep
			? this._state.rebasedOnto(stored, data.predicateText)
			: StatementRowState.of(stored, data.predicateText).withRejection(this._state.rejection);
	}

	/**
	 * Give the row up, as its card does once the property of the row is gone: writes asked for
	 * are dropped, and an applied edit is not waited for. A write on its way still ends.
	 */
	retire(): void {
		this._retired = true;
		this._writes = { predicate: false, values: false };
		this._awaitedVersion = undefined;
	}

	/**
	 * Take the text of the predicate field as it is typed.
	 * @param text The text.
	 */
	inputPredicate(text: string): void {
		this._update(this._state.withPredicateText(text));
	}

	/**
	 * Take a predicate picked from the options of the predicate field: the field shows its label,
	 * else its prefixed name or its IRI, and the predicate is taken as {@link commitPredicate} takes
	 * it. Where the document declares no prefix for its namespace, the edit writing it declares the
	 * one proposed.
	 * @param option The option picked.
	 */
	pickPredicate(option: ResourceOptionData): void {
		const text = option.label || option.prefixedName || `<${option.subject.value}>`;

		this._pickedPredicate = { text, iri: option.subject.value, label: option.label };
		this._proposePrefixOf(option);
		this._update(this._state.withPredicateText(text));
		this.commitPredicate();
	}

	/**
	 * The label of a predicate picked from the options of the predicate field, which the row shows
	 * for it where the document does not describe it.
	 * @param iri The IRI of the predicate.
	 * @returns The label, or `undefined` where the predicate was not picked.
	 */
	labelOfPicked(iri: string): string | undefined {
		return this._pickedPredicate?.iri === iri ? this._pickedPredicate.label || undefined : undefined;
	}

	/**
	 * Take the predicate the predicate field names, as leaving or confirming the field does: a row
	 * for a new statement keeps it until the row is written, any other row writes it.
	 */
	commitPredicate(): void {
		const reading = this._readPredicate();

		if (!reading.term) {
			this._update(this._state.withProblem(reading.problem));

			return;
		}

		if (this.isNew) {
			this._update(this._state.withPredicate(reading.term.value));
		} else if (reading.term.value !== this._state.stored.predicate) {
			this._request('predicate');
		}
	}

	/**
	 * Take the text of a literal as it is typed.
	 * @param index The index of the value.
	 * @param text The text.
	 */
	inputLiteral(index: number, text: string): void {
		this._update(this._state.withLiteralText(index, text));
	}

	/**
	 * Give a literal another language tag or datatype, as the tag picker does.
	 * @param index The index of the value.
	 * @param annotation The annotation.
	 */
	inputLiteralAnnotation(index: number, annotation: LiteralAnnotation): void {
		this._update(this._state.withLiteralAnnotation(index, annotation));
	}

	/**
	 * Give a literal the language or datatype picked from the annotation picker. Where the document
	 * declares no prefix for the namespace of a datatype of the workspace, the edit writing it
	 * declares the one proposed.
	 * @param index The index of the value.
	 * @param annotation The annotation.
	 * @param missingPrefix The prefix proposed for the datatype, if any.
	 */
	pickLiteralAnnotation(index: number, annotation: LiteralAnnotation, missingPrefix?: PrefixProposal): void {
		if (annotation.datatype && missingPrefix) {
			this._proposedPrefixes.set(annotation.datatype, missingPrefix);
		}

		this.inputLiteralAnnotation(index, annotation);
	}

	/**
	 * Take the first text typed into the empty field of a language the row lacks: it becomes a
	 * literal of the language after the other values. Nothing typed adds nothing.
	 * @param language The language tag.
	 * @param text The text.
	 */
	inputMissingLiteral(language: string, text: string): void {
		if (text !== '') {
			this._update(this._state.withDraft(this._state.draft.withValueAppended(RdfDataFactory.literal(text, language))));
		}
	}

	/**
	 * Take the text of the field for a new value as it is typed, and where it goes.
	 * @param text The text.
	 * @param target Where the text goes; after the values when absent.
	 */
	inputPending(text: string, target?: ValueInputTarget): void {
		this._update(this._state.withPendingText(text, target));
	}

	/**
	 * Edit a resource value in place: its label goes into the field of a new value, and taking the
	 * text puts what it reads as in the place of the value; the label taken as it is keeps the value.
	 * @param index The index of the value.
	 * @param text The label of the value.
	 */
	editValue(index: number, text: string): void {
		this._editedValueText = text;
		this._update(this._state.withPendingText(text, { kind: 'replace', index }));
	}

	/**
	 * Give up the text typed for a new value, or the edit of a value in place, which keeps the value
	 * as it was.
	 */
	cancelPending(): void {
		this._update(this._state.withPendingCleared());
	}

	/**
	 * Add a value picked or typed for the field of a new value, and empty the field.
	 * @param term The term.
	 */
	addValue(term: TermData['term']): void {
		this._update(this._state.withValueAppended(term));
	}

	/**
	 * Add a term picked from the options of the field for a new value where it goes, in the place of
	 * the value edited in place or into the gap of the caret, and empty the field. Where
	 * the document declares no prefix for its namespace, the edit writing it declares the one
	 * proposed.
	 * @param option The option picked.
	 * @param target Where the term goes; where the text typed goes when absent.
	 */
	pickValue(option: ResourceOptionData, target?: ValueInputTarget): void {
		this._proposePrefixOf(option);
		this._update(this._state.withPendingText(this._state.pendingText, target ?? this._state.pendingTarget).withPendingTaken(option.subject));
	}

	/**
	 * Start a literal after the values with text typed for a new value, as `"` in the empty input
	 * does, or a datatype or language picked for the typed text, and empty the input. An empty
	 * literal goes again when the row is left. Where the document declares no prefix for the
	 * namespace of a datatype of the workspace, the edit writing it declares the one proposed.
	 * @param text The text of the literal.
	 * @param annotation The language or datatype of the literal; neither for a plain string.
	 * @param missingPrefix The prefix proposed for the datatype, if any.
	 * @returns The index of the literal among the values.
	 */
	startLiteral(text: string, annotation: LiteralAnnotation = {}, missingPrefix?: PrefixProposal): number {
		const index = this._state.draft.values.length;

		this.addValue(RdfDataFactory.literal(text));

		if (annotation.datatype || annotation.language) {
			this.pickLiteralAnnotation(index, annotation, missingPrefix);
		}

		return index;
	}

	/**
	 * Turn a literal into the resource its text names, as picking resource for it does: a
	 * prefixed name, an `<iri>` or an IRI written without angle brackets. An empty literal is
	 * removed, and a text that names no resource keeps the literal and shows why.
	 * @param index The index of the literal.
	 */
	turnLiteralIntoResource(index: number): void {
		const value = this._state.draft.values[index];
		const term = value ? (value.kind === 'written' ? value.view.term : value.term) : undefined;

		if (term?.termType !== 'Literal') {
			return;
		}

		if (term.value.trim() === '') {
			this.removeValue(index);

			return;
		}

		const reading = this._data.reader.readResourceText(term.value);

		this._update(reading.term ? this._state.withValueReplaced(index, reading.term) : this._state.withProblem(reading.problem));
	}

	/**
	 * Add the resource the text typed for a new value names where the text goes, or show why it
	 * names none; the emptied text of a value edited in place removes the value. Text for a literal
	 * never stays in the input: it starts a literal of its own.
	 */
	commitPending(): void {
		const reading = this._readPending();

		if (reading?.term) {
			this._update(this._state.withPendingTaken(reading.term));
		} else if (reading) {
			this._update(this._state.withProblem(reading.problem));
		} else if (this._state.pendingTarget?.kind === 'replace') {
			this._update(this._state.withPendingCleared(true));
		}
	}

	/**
	 * Remove a value.
	 * @param index The index of the value.
	 */
	removeValue(index: number): void {
		this._update(this._state.withoutValue(index));
	}

	/**
	 * Remove several values at once, as removing a selection of values does.
	 * @param indexes The indexes of the values.
	 */
	removeValues(indexes: readonly number[]): void {
		this._update(this._state.withoutValues(indexes));
	}

	/**
	 * Give a list the document writes the items it is to be written with, and write it at once, as
	 * removing, adding and moving its items does: the list is written anew in its place, its
	 * written items kept as they are written.
	 * @param index The index of the list among the values.
	 * @param items The items.
	 */
	setListItems(index: number, items: readonly ListItemValue[]): void {
		this._update(this._state.withListItems(index, items));
		this._requestValues();
	}

	/**
	 * Add a term picked from the options of the input of a list where the input stands among its
	 * items, and write the list. Where the document declares no prefix for its namespace, the edit
	 * declares the one proposed.
	 * @param index The index of the list among the values.
	 * @param items The items of the list as they stand.
	 * @param option The option picked.
	 * @param at The place among the items the term goes to; after them when absent.
	 */
	pickListItem(index: number, items: readonly ListItemValue[], option: ResourceOptionData, at: number = items.length): void {
		this._proposePrefixOf(option);
		this.setListItems(index, [...items.slice(0, at), { kind: 'term', term: option.subject }, ...items.slice(at)]);
	}

	/**
	 * Move a value to another place among the values and write the new order, as dropping a dragged
	 * pill or moving one by the keyboard does: a move is done once made, and a dragged pill need not
	 * hold the focus that leaving the row writes by.
	 * @param from The index of the value.
	 * @param to The index the value has afterwards.
	 */
	moveValue(from: number, to: number): void {
		this.moveValues([from], to);
	}

	/**
	 * Move values to another place among the values, together in their order, and write the new
	 * order, as dropping a dragged selection of pills does.
	 * @param from The indexes of the values.
	 * @param to The index the first of them has afterwards.
	 */
	moveValues(from: readonly number[], to: number): void {
		this._update(this._state.withValuesMoved(from, to));
		this._requestValues();
	}

	/**
	 * Add values read from pasted text where the caret stands and write them, as pasting into a box
	 * of values does: terms as they are, nodes and lists with all they hold.
	 * @param values The values, in order.
	 * @param at The index the first value has among the values; after them when absent.
	 */
	pasteValues(values: readonly StatementValue[], at: number = this._state.draft.values.length): void {
		this._update(this._state.withDraft(this._state.draft.withValuesPasted(values, at)));
		this._requestValues();
	}

	/**
	 * Replace a value with those the text of its class expression reads as, and write them: the
	 * expression the value already is is referred to by its anchor and stays as it is written, the
	 * others are written anew. Text that reads as no value removes the value.
	 * @param target The value.
	 * @param at The index of the value, where it is no longer among the values.
	 * @param values The values read, in order.
	 * @param expressions The text of each value read, in the order of the values.
	 */
	replaceExpression(target: RowValue, at: number, values: readonly StatementValue[], expressions: readonly ManchesterExpressionData[]): void {
		const written = [...this._state.draft.values, ...this._state.stored.values];

		this._update(this._state.withDraft(this._state.draft.withExpressionReplaced(target, at, values, expressions, written)));
		this._requestValues();
	}

	/**
	 * Replace the values the text of the values of the row shows with those read from it, and write
	 * the row.
	 * @param targets The values the text showed.
	 * @param values The values read, in order.
	 * @param expressions The text of each value read, in the order of the values.
	 */
	replaceTextValues(targets: readonly RowValue[], values: readonly StatementValue[], expressions: readonly ManchesterExpressionData[]): void {
		const written = [...this._state.draft.values, ...this._state.stored.values];

		this._update(this._state.withDraft(this._state.draft.withTextValuesReplaced(targets, values, expressions, written)));
		this._requestValues();
	}

	/**
	 * Some of the values as the clipboard takes them, as copying a selection of values does.
	 * @param indexes The indexes of the values, in order.
	 * @returns The values.
	 */
	copiedValuesOf(indexes: readonly number[]): StatementValue[] {
		return this._state.draft.toCopiedValues(indexes);
	}

	/**
	 * Move a value before or after another, as dragging the grip of a nested card or moving it by the
	 * keyboard does. Two values the document writes move in the document, a value with the statement
	 * of its own it is written in; the comments above it go with it. Any other move changes the order
	 * of the values of the row and writes them.
	 * @param index The index of the value.
	 * @param target The index of the value it moves next to.
	 * @param placement Whether it goes before or after that value.
	 */
	moveValueNextTo(index: number, target: number, placement: 'before' | 'after'): void {
		const anchor = _writtenAnchorOf(this._state.draft.values[index]);
		const targetAnchor = _writtenAnchorOf(this._state.draft.values[target]);

		if (anchor !== undefined && targetAnchor !== undefined && !this.isNew) {
			this._writes.valueMove = { anchor, target: targetAnchor, placement };
			this._editing.requestWrite(this);

			return;
		}

		const after = placement === 'before' ? target : target + 1;

		this.moveValue(index, after > index ? after - 1 : after);
	}

	/**
	 * Write the property of the row before or after the property of another row, as dragging the
	 * grip of the row or moving it by the keyboard does.
	 * @param move The place.
	 */
	moveProperty(move: PropertyPosition): void {
		if (this.isNew) {
			return;
		}

		this._writes.move = move;
		this._editing.requestWrite(this);
	}

	/**
	 * Add values after the others and write them, as a new statement of the predicate of the row
	 * does.
	 * @param values The values.
	 */
	appendValues(values: readonly RowValue[]): void {
		this._update(this._state.withDraft(this._state.draft.withValuesAppended(values.filter(value => value.kind === 'term'))));
		this._requestValues();
	}

	/**
	 * Start a new blank node where the caret of the values stands, as `[` in the empty input of a
	 * new value does. It is written once its type is chosen.
	 * @param at The index the node has among the values; after them when absent.
	 */
	addNode(at: number = this._state.draft.values.length): void {
		this._update(this._state.withDraft(this._state.draft.withNodeInserted(at)));
	}

	/**
	 * Choose the type of a new blank node, or take it back.
	 * @param index The index of the node among the values.
	 * @param type The type, or `undefined` for none.
	 */
	setNodeType(index: number, type: NamedNode | undefined): void {
		this._update(this._state.withDraft(this._state.draft.withNodeType(index, type)));
	}

	/**
	 * Choose the type of a new blank node from the options of its type field. Where the document
	 * declares no prefix for its namespace, the edit writing it declares the one proposed.
	 * @param index The index of the node among the values.
	 * @param option The option picked.
	 */
	pickNodeType(index: number, option: ResourceOptionData): void {
		this._proposePrefixOf(option);
		this.setNodeType(index, option.subject);
	}

	/**
	 * Add a copy of a written value after it and write the row, as Duplicate does.
	 * @param index The index of the value.
	 */
	duplicateValue(index: number): void {
		this._update(this._state.withDraft(this._state.draft.withValueCopied(index)));
		this._requestValues();
	}

	/**
	 * Remove the property with all its values and write that, as the remove button of a row does.
	 */
	removeProperty(): void {
		this._removed = true;
		this._update(this._state.withDraft(new StatementDraft(this._state.draft.predicate, [])));
		this._requestValues();
	}

	/**
	 * Give up what was typed, as Escape does. A row for a new statement is handed back to the card,
	 * which closes it.
	 */
	revert(): void {
		this._update(StatementRowState.of(this._state.stored, this._data.predicateText).withRejection(this._state.rejection));

		if (this.isOpen) {
			this._owner.abandoned(this);
		}
	}

	/**
	 * Write the values unless a literal does not fit its datatype, as Enter does.
	 */
	confirm(): void {
		this._requestValues();
	}

	/**
	 * Write the values as typing rests, as {@link confirm} does, unless a literal was emptied: that
	 * goes only as the row is left, so that clearing a text to type it anew writes nothing.
	 */
	confirmTyped(): void {
		const draft = this._state.draft;

		if (draft.withoutEmptiedLiterals() === draft) {
			this.confirm();
		}
	}

	/**
	 * Write the row as the focus leaves it: text typed for a new value is taken as one, and text
	 * that reads as no term stays with its problem shown rather than being lost. Literals whose text
	 * their datatype does not take stay as typed too, and keep the row from being written until they
	 * are fixed or reverted. New blank nodes no type was chosen for go, as do literals whose text
	 * was emptied. A row for a new statement left with nothing typed is handed back to the card,
	 * which closes it.
	 */
	leave(): void {
		const draft = this._state.draft.withoutUntypedNodes().withoutEmptiedLiterals();

		if (this.isOpen && this._state.predicateText === '' && this._state.pendingText === '' && draft.values.length === 0) {
			this._owner.abandoned(this);

			return;
		}

		this._update(_leftPending(this._state, this._readPending()));
		this._requestValues();
	}

	/**
	 * Put a value back to what is stored, as Escape does in a literal its datatype does not take:
	 * the value it replaces, or none where it replaces none.
	 * @param index The index of the value.
	 */
	revertValue(index: number): void {
		this._update(this._state.withDraft(_withValuesReverted(this._state.draft, new Set([index]))));
	}

	/**
	 * Stop showing why the row was not written.
	 */
	dismissRejection(): void {
		this._update(this._state.withRejection(undefined));
	}

	takeEdit(): EditOperation[] | undefined {
		let operation: EditOperation | undefined;

		if (this._writes.predicate) {
			this._writes.predicate = false;
			operation = this._predicateEdit();
		}

		if (!operation && this._writes.values) {
			this._writes.values = false;
			operation = this._valuesEdit();
		}

		if (!operation && this._writes.move) {
			operation = this._moveEdit(this._writes.move);
			this._writes.move = undefined;
		}

		if (!operation && this._writes.valueMove) {
			operation = this._valueMoveEdit(this._writes.valueMove);
			this._writes.valueMove = undefined;
		}

		if (!operation) {
			return undefined;
		}

		this._sending = true;
		this._update(this._state.withRejection(undefined));

		return [...this._prefixDeclarationsFor(operation), operation];
	}

	settle(outcome: EditOutcome): void {
		this._sending = false;

		if (outcome.ok) {
			this._awaitedVersion = this._retired ? undefined : outcome.version;

			return;
		}

		this._writes = { predicate: false, values: false };
		this._claimedPredicate = undefined;
		this._submitted = false;
		this._update(this._state.withDraft(this._state.draft.withNodesSent(false)).withRejection({ kind: 'refused', problem: outcome.problem }));
	}

	/**
	 * Read the text typed for a new value as the resource it names: the label of a value edited in
	 * place, left as it is, names the value.
	 * @returns The IRI, or why the text names none; `undefined` when nothing was typed.
	 */
	private _readPending(): IriReading | undefined {
		const text = this._state.pendingText;
		const kept = this._keptEditedValue(text);

		if (kept) {
			return { term: kept };
		}

		return text.trim() === '' ? undefined : this._data.reader.readResourceText(text);
	}

	/**
	 * The value edited in place where the text of the field is still the label it started with.
	 * @param text The text of the field.
	 * @returns The value, or `undefined` where no value is edited in place or its text changed.
	 */
	private _keptEditedValue(text: string): NamedNode | undefined {
		const target = this._state.pendingTarget;

		if (target?.kind !== 'replace' || text !== this._editedValueText) {
			return undefined;
		}

		const value = this._state.draft.values[target.index];
		const term = value ? (value.kind === 'written' ? value.view.term : value.term) : undefined;

		return term?.termType === 'NamedNode' ? term : undefined;
	}

	/**
	 * Ask for the values to be written when they differ from what is stored, or for a new row,
	 * once they state a statement. Nothing is asked for while a literal does not fit its datatype:
	 * the row is written once it is fixed or reverted.
	 */
	private _requestValues(): void {
		const draft = this._state.draft;

		if (this.unfittingLiterals.size > 0 || (this.isNew ? !draft.isComplete : draft.hasSameValues(this._state.stored))) {
			return;
		}

		if (this.isNew && !this._submitted) {
			this._submitted = true;
			this._owner.submitted(this);
		}

		this._request('values');
	}

	/**
	 * Queue a write and hand the row to the controller.
	 * @param write The write.
	 */
	private _request(write: 'predicate' | 'values'): void {
		this._writes[write] = true;
		this._editing.requestWrite(this);
	}

	/**
	 * Build the edit of the predicate the predicate field names, now that it can be sent.
	 * @returns The operation, or `undefined` when the field names the stored predicate or none.
	 */
	private _predicateEdit(): EditOperation | undefined {
		const reading = this._readPredicate();
		const predicate = this._state.stored.predicate;

		if (!reading.term || !predicate || reading.term.value === predicate) {
			return undefined;
		}

		this._claimedPredicate = reading.term.value;

		return { op: 'setPredicate', subject: this._data.subject, predicate, newPredicate: reading.term.value };
	}

	/**
	 * Read the predicate the predicate field names: the stored one while the field shows the label
	 * it started with, the one picked while the field shows the text of the pick, which may use a
	 * prefix the document does not declare yet, else the typed text.
	 * @returns The reading.
	 */
	private _readPredicate(): IriReading {
		const picked = this._pickedPredicate;
		const stored = this._state.stored.predicate;

		if (stored && this._state.predicateText === this._data.predicateText) {
			return { term: RdfDataFactory.namedNode(stored) };
		}

		if (picked && picked.text === this._state.predicateText) {
			return { term: RdfDataFactory.namedNode(picked.iri) };
		}

		return this._data.reader.readPredicate(this._state.predicateText);
	}

	/**
	 * Remember the prefix a picked term is written with, where the document declares none for its
	 * namespace yet.
	 * @param option The option picked.
	 */
	private _proposePrefixOf(option: ResourceOptionData): void {
		if (option.missingPrefix) {
			this._proposedPrefixes.set(option.subject.value, option.missingPrefix);
		}
	}

	/**
	 * The declarations of the prefixes the picked terms an edit writes are written with. Each is
	 * declared once: a later edit finds it in the document.
	 * @param operation The edit.
	 * @returns The `declarePrefix` operations, or none.
	 */
	private _prefixDeclarationsFor(operation: EditOperation): EditOperation[] {
		const declarations = new Map<string, EditOperation>();

		for (const iri of _writtenIrisOf(operation)) {
			const proposed = this._proposedPrefixes.get(iri);

			if (proposed && !declarations.has(proposed.prefix)) {
				declarations.set(proposed.prefix, { op: 'declarePrefix', prefix: proposed.prefix, namespace: proposed.namespace });
			}
		}

		for (const [iri, proposed] of this._proposedPrefixes) {
			if (declarations.has(proposed.prefix)) {
				this._proposedPrefixes.delete(iri);
			}
		}

		return Array.from(declarations.values());
	}

	/**
	 * Build the edit that moves the property of the row, now that it can be sent.
	 * @param move The place the property moves to.
	 * @returns The operation, or `undefined` while the row has no stored predicate.
	 */
	private _moveEdit(move: PropertyPosition): EditOperation | undefined {
		const predicate = this._state.stored.predicate;

		return predicate ? { op: 'moveProperty', subject: this._data.subject, predicate, ...move } : undefined;
	}

	/**
	 * Build the edit that moves a written value next to another.
	 * @param move The anchors of the two values and the side.
	 * @returns The operation, or `undefined` while the row names no stored predicate.
	 */
	private _valueMoveEdit(move: NonNullable<QueuedWrites['valueMove']>): EditOperation | undefined {
		const predicate = this._state.stored.predicate;

		return predicate ? { op: 'moveValue', subject: this._data.subject, predicate, ...move } : undefined;
	}

	/**
	 * Build the edit of the values, now that it can be sent. A new statement whose predicate the
	 * card shows goes into the row of that predicate instead, since writing it on its own would
	 * replace the values of the predicate. A literal its datatype does not take, typed after the
	 * write was asked for, holds the row back until it is fixed or reverted.
	 * @returns The operation, or `undefined` when there is nothing to write here.
	 */
	private _valuesEdit(): EditOperation | undefined {
		const draft = this._state.draft;

		if (this.unfittingLiterals.size > 0) {
			return undefined;
		}

		if (!this.isNew) {
			const predicate = this._state.stored.predicate;

			return predicate && !draft.hasSameValues(this._state.stored)
				? this._setValues(predicate, draft)
				: undefined;
		}

		if (!draft.predicate || !draft.isComplete) {
			this._submitted = false;

			return undefined;
		}

		const row = this._owner.rowOf(draft.predicate);

		if (row === 'notEditable') {
			this._submitted = false;
			this._update(this._state.withRejection({ kind: 'predicateNotEditable', predicate: draft.predicate }));

			return undefined;
		}

		if (row) {
			row.appendValues(draft.values);
			this._owner.merged(this);

			return undefined;
		}

		this._claimedPredicate = draft.predicate;

		return this._setValues(draft.predicate, draft);
	}

	/**
	 * Build the edit that writes the values of a draft, and mark its new blank nodes as sent, so
	 * they are found among the blank nodes the edit writes.
	 * @param predicate The IRI of the predicate.
	 * @param draft The draft.
	 * @returns The edit.
	 */
	private _setValues(predicate: string, draft: StatementDraft): EditOperation {
		this._state = this._state.withDraft(draft.withNodesSent(true));

		const position = this.isNew ? this._data.position : undefined;

		return { op: 'setValues', subject: this._data.subject, predicate, values: draft.toStatementValues(), ...(position ? { position } : {}) };
	}

	/**
	 * Replace the state and tell the subscribers.
	 * @param state The next state.
	 */
	private _update(state: StatementRowState): void {
		this._state = state;

		for (const listener of this._listeners) {
			listener();
		}
	}
}

/**
 * The IRIs an edit writes as predicates, values and datatypes of literals, those of new blank
 * nodes and lists included.
 * @param operation The edit.
 * @returns The IRIs, in no particular order.
 */
function _writtenIrisOf(operation: EditOperation): string[] {
	if (operation.op === 'setPredicate') {
		return [operation.newPredicate];
	}

	if (operation.op === 'setValues') {
		return [operation.predicate, ...operation.values.flatMap(_irisOfValue)];
	}

	return [];
}

/**
 * The IRIs a value of an edit writes.
 * @param value The value.
 * @returns The IRIs.
 */
function _irisOfValue(value: StatementValue): string[] {
	switch (value.kind) {
		case 'term':
			if (value.term.termType === 'Literal') {
				return [value.term.datatype.value];
			}

			return value.term.termType === 'NamedNode' ? [value.term.value] : [];
		case 'list':
			return value.items.flatMap(_irisOfValue);
		case 'node':
			return value.statements.flatMap(statement => [statement.predicate, ...statement.values.flatMap(_irisOfValue)]);
		default:
			return [];
	}
}

/**
 * The statement a row starts from: its property, else the predicate it is given, else nothing.
 * @param data The data of the row.
 * @returns The statement.
 */
function _storedOf(data: StatementRowData): StatementDraft {
	if (data.property) {
		return StatementDraft.fromProperty(data.property);
	}

	return data.predicate ? new StatementDraft(data.predicate, []) : StatementDraft.EMPTY;
}

/**
 * Find the literals of a draft whose text their datatype does not take.
 * @param draft The draft.
 * @returns The indexes of the values.
 */
function _unfittingLiteralsOf(draft: StatementDraft): Set<number> {
	const unfitting = new Set<number>();

	draft.values.forEach((value, index) => {
		if (value.kind === 'term' && !LiteralDatatypes.fitsTerm(value.term)) {
			unfitting.add(index);
		}
	});

	return unfitting;
}

/**
 * The state of a row as the focus leaves it: the text typed for a new value is taken where it goes,
 * an emptied value edited in place goes, and text that reads as no term stays with its problem.
 * New blank nodes no type was chosen for go, as do literals whose text was emptied.
 * @param state The state of the row.
 * @param reading What the text typed for a new value reads as; `undefined` when nothing was typed.
 * @returns The state that can be written.
 */
function _leftPending(state: StatementRowState, reading: IriReading | undefined): StatementRowState {
	let next: StatementRowState;

	if (reading?.term) {
		next = state.withPendingTaken(reading.term);
	} else if (reading) {
		next = state.withProblem(reading.problem);
	} else {
		next = state.withPendingCleared(true);
	}

	return next.withDraft(next.draft.withoutUntypedNodes().withoutEmptiedLiterals());
}

/**
 * Put values back to the values they replace, or drop those that replace none.
 * @param draft The draft.
 * @param indexes The indexes of the values.
 * @returns The draft with the values reverted.
 */
function _withValuesReverted(draft: StatementDraft, indexes: ReadonlySet<number>): StatementDraft {
	const values = draft.values.flatMap((value, index) => {
		if (!indexes.has(index) || value.kind !== 'term') {
			return [value];
		}

		return value.replaces ? [{ kind: 'written' as const, view: value.replaces }] : [];
	});

	return new StatementDraft(draft.predicate, values);
}

/**
 * The anchor of a value the document writes.
 * @param value The value, if any.
 * @returns The anchor, or `undefined` for a value that is not written, or has none.
 */
function _writtenAnchorOf(value: RowValue | undefined): number | undefined {
	return value?.kind === 'written' ? value.view.anchor : undefined;
}
