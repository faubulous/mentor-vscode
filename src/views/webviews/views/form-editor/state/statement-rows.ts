import { BlankNode, NamedNode } from '@rdfjs/types';
import { PlaceholderRowData, PredicateData, TermData } from '../form-editor-model';
import { splitInferredValues } from '@src/services/resource/inferred-statements';
import { TypedTermReader } from '../services/statement/typed-term-reader';
import { IEditingController } from './editing-controller.interface';
import { PropertyPosition } from './property-position';
import { StatementDraft } from './statement-draft';
import { StatementRowData } from './statement-row-data';
import { StatementRowEditor } from './statement-row-editor';
import { StatementRowOwner } from './statement-row-owner';

/**
 * The properties of no asserted values made for the properties with nothing but inferred values,
 * so that a row receives the same property as long as the card does.
 */
const EMPTY_PROPERTIES = new WeakMap<PredicateData, PredicateData>();

/**
 * One row of a card: a property, edited when the card can write it, or a row a new statement is
 * typed into.
 */
export interface StatementRowEntry {
	/**
	 * The key the row is rendered by, which stays while the row lives.
	 */
	key: string;

	/**
	 * The property the row shows, or none for a row a new statement is typed into.
	 */
	property?: PredicateData;

	/**
	 * Edits the row; absent for a property the row only reads.
	 */
	editor?: StatementRowEditor;

	/**
	 * The values of the property the reasoner infers, which an edited row shows after those it
	 * edits, read-only. A row that only reads has them among the values of its property.
	 */
	inferredValues?: readonly TermData[];

	/**
	 * Whether the row leads the rows of its card, as the type of a blank node or the label of a
	 * resource does.
	 */
	isLeading?: boolean;

	/**
	 * The placeholder row the row is, for a property resources of the types of a new resource
	 * commonly have: its predicate is given, and nothing is written until a value is typed.
	 */
	placeholder?: PlaceholderRowData;
}

/**
 * What a card hands its rows each time it renders.
 */
export interface StatementRowsData {
	/**
	 * The resource of the rows.
	 */
	subject: NamedNode | BlankNode;

	/**
	 * The resource of the card of the list that shows the rows: the subject itself, or the card a
	 * nested blank node is shown in.
	 */
	card: NamedNode | BlankNode;

	/**
	 * The properties of the resource, in document order.
	 */
	properties: readonly PredicateData[];

	/**
	 * The document version the properties belong to.
	 */
	version: number;

	/**
	 * Whether the properties belong to an earlier version while the current one loads.
	 */
	stale: boolean;

	/**
	 * Reads what is typed, with the prefixes of the document.
	 */
	reader: TypedTermReader;

	/**
	 * Tells how the predicate of a property is written in its field.
	 */
	predicateTextOf: (property: PredicateData) => string;

	/**
	 * The placeholder rows the card offers, as the card of a resource the form created does; the
	 * rows of predicates the resource has and those dismissed are not shown.
	 */
	placeholderRows?: readonly PlaceholderRowData[];
}

/**
 * The row that leads the rows of a card: the property of the most preferred of some predicates,
 * such as the label predicates of a card of the list or the type of a nested card, or while the
 * resource has none of them, a row that stands in for it whose value writes the first of them.
 */
export interface LeadingRow {
	/**
	 * The IRIs of the predicates the row shows, most preferred first.
	 */
	predicates: readonly string[];

	/**
	 * How the predicate of the row that stands in is written.
	 */
	predicateText: string;
}

/**
 * How the rows of a card are led.
 */
export interface StatementRowsOptions {
	/**
	 * The row that leads the rows, if one does.
	 */
	leadingRow?: LeadingRow;
}

/**
 * The statement rows of a card that can be written: a row per property, in document order, and
 * after them the rows for new statements, which Add property opens and which close again when they
 * are left with nothing typed. A row keeps its editor, and with it what was typed and the focus,
 * for as long as the card shows its predicate, found by the IRI of the predicate rather than by
 * its place; a row that wrote a new predicate or a new statement moves on to the property of that
 * predicate.
 */
export class StatementRows implements StatementRowOwner {
	private readonly _listeners = new Set<() => void>();

	private _editors: StatementRowEditor[] = [];

	private _notEditable = new Set<string>();

	private _nextId = 1;

	private _revision = 0;

	private _data?: StatementRowsData;

	private _leadingPlaceholder?: StatementRowEditor;

	private readonly _positions = new Map<StatementRowEditor, PropertyPosition>();

	private readonly _placeholders = new Map<StatementRowEditor, PlaceholderRowData>();

	/**
	 * Create the rows of a card.
	 * @param _editing Writes the rows.
	 * @param _options How the rows offer new statements.
	 */
	constructor(private readonly _editing: IEditingController, private readonly _options: StatementRowsOptions = {}) { }

	/**
	 * How many times the rows changed outside of a render of the card.
	 */
	get revision(): number {
		return this._revision;
	}

	/**
	 * Subscribe to the changes of the rows outside of a render of the card: a row opened for a
	 * new statement, or one that went.
	 * @param listener Invoked on every change.
	 * @returns A function that removes the subscription.
	 */
	subscribe(listener: () => void): () => void {
		this._listeners.add(listener);

		return () => this._listeners.delete(listener);
	}

	/**
	 * Match the properties of the card with the rows, as the card renders: each editable property
	 * goes to the row that claims its predicate, else to the row that holds it, else to a new row.
	 * A row whose property went goes too, and rows for new statements stay. A row edits the values
	 * its property asserts only; those inferred it shows besides, and a property with nothing but
	 * inferred values is a row of no values that asserted ones can be added to. The placeholder rows
	 * follow the rows of the properties, each in its slot, which the row keeps once its value is
	 * written; the rows for new statements end the rows.
	 * @param data The data of the card.
	 * @returns The rows in the order they are shown.
	 */
	reconcile(data: StatementRowsData): readonly StatementRowEntry[] {
		const unmatched = new Set(this._editors);
		const entries: StatementRowEntry[] = [];

		this._data = data;

		const leadingPredicate = this._leadingPredicateOf(data.properties);
		let leadingEntry: StatementRowEntry | undefined;
		let leadingInferred: TermData[] | undefined;

		this._notEditable = new Set();

		for (const property of data.properties) {
			const predicate = property.predicate.term.termType === 'NamedNode' ? property.predicate.term.value : '';
			const split = splitInferredValues(property);
			const inferred = split.inferred;

			// The row that stands in for a missing leading property shows what is inferred of it.
			if (!split.asserted && !leadingPredicate && predicate === this._options.leadingRow?.predicates[0]) {
				leadingInferred = inferred;
				continue;
			}

			const asserted = split.asserted ?? _withoutValues(property);

			if (!StatementDraft.canEdit(asserted)) {
				this._notEditable.add(predicate);
				entries.push({ key: `read-${predicate}`, property });
				continue;
			}

			const editor = this._editorFor(predicate, unmatched) ?? this._create({ ...data, property: asserted, predicateText: data.predicateTextOf(asserted) });
			const inferredValues = inferred.length > 0 ? inferred : undefined;

			unmatched.delete(editor);
			editor.deliver({ ...data, property: asserted, predicateText: data.predicateTextOf(asserted) });

			if (predicate === leadingPredicate) {
				leadingEntry = { key: `row-${editor.id}`, property: asserted, editor, inferredValues, isLeading: true };
			} else {
				entries.push({ key: `row-${editor.id}`, property: asserted, editor, inferredValues });
			}
		}

		for (const editor of unmatched) {
			if (!editor.isNew) {
				editor.retire();
			}
		}

		this._editors = this._editors.filter(editor => !unmatched.has(editor) || editor.isNew);

		const slots = this._getSlots(data);
		const slotted = _inSlots(entries, this._placeholderEntries(data, slots), slots);

		entries.splice(0, entries.length, ...slotted);

		for (const editor of this._editors.filter(current => current.isNew && current !== this._leadingPlaceholder && !this._placeholders.has(current))) {
			const position = this._positions.get(editor);

			editor.deliver({ ...data, property: undefined, predicateText: editor.state.predicateText, position });
			_insertAt(entries, { key: `row-${editor.id}`, editor }, position);
		}

		if (this._options.leadingRow) {
			entries.unshift(leadingEntry ?? { ...this._leadingPlaceholderEntry(data, this._options.leadingRow), inferredValues: leadingInferred });
		}

		return entries;
	}

	rowOf(predicate: string): StatementRowEditor | 'notEditable' | undefined {
		if (this._notEditable.has(predicate)) {
			return 'notEditable';
		}

		return this._editors.find(editor => !editor.isNew && editor.state.stored.predicate === predicate);
	}

	submitted(): void {
		this._notify();
	}

	merged(row: StatementRowEditor): void {
		this._editors = this._editors.filter(editor => editor !== row);
		this._positions.delete(row);
		this._placeholders.delete(row);

		if (row === this._leadingPlaceholder) {
			this._leadingPlaceholder = undefined;
		}

		this._notify();
	}

	abandoned(row: StatementRowEditor): void {
		if (row !== this._leadingPlaceholder && !this._placeholders.has(row)) {
			this.merged(row);
		}
	}

	/**
	 * Dismiss a placeholder row, as Escape in it or its remove button does: the card does not offer
	 * it again while it offers placeholder rows.
	 * @param row The row.
	 */
	dismiss(row: StatementRowEditor): void {
		const placeholder = this._placeholders.get(row);

		if (placeholder) {
			this._editing.createdResources.dismiss(row.subject, placeholder.predicate);
			this.merged(row);
		}
	}

	/**
	 * Open a row for a new statement next to the row of another predicate, or after the others, as
	 * the insert gaps between the rows do; or find the one that is open, which moves there while
	 * nothing is typed into it.
	 * @param position Where the row stands, and its statement is written; after the others when
	 * absent.
	 * @returns The row, or `undefined` before the card rendered its rows.
	 */
	addRow(position?: PropertyPosition): StatementRowEditor | undefined {
		const open = this._editors.find(editor => editor.isOpen && editor !== this._leadingPlaceholder && !this._placeholders.has(editor));

		if (!this._data || (open && !open.isBlank)) {
			return open;
		}

		const known = open && this._positions.get(open);

		if (open && known?.target === position?.target && known?.placement === position?.placement) {
			return open;
		}

		const editor = open ?? this._create({ ...this._data, property: undefined, predicateText: '' });

		if (position) {
			this._positions.set(editor, position);
		} else {
			this._positions.delete(editor);
		}

		this._notify();

		return editor;
	}

	/**
	 * The predicate of the property that leads the rows: the most preferred of the leading
	 * predicates the resource asserts a value of.
	 * @param properties The properties of the resource.
	 * @returns The IRI of the predicate, or `undefined` when no row leads or the resource has none.
	 */
	private _leadingPredicateOf(properties: readonly PredicateData[]): string | undefined {
		const asserted = properties.filter(property => property.values.some(value => !value.inferred));
		const predicates = new Set(asserted.flatMap(property => property.predicate.term.termType === 'NamedNode' ? [property.predicate.term.value] : []));

		return this._options.leadingRow?.predicates.find(predicate => predicates.has(predicate));
	}

	/**
	 * The row that stands in for the leading property while the resource has none: a row for a new
	 * statement of the first leading predicate, kept across renders. Once its value is written it
	 * claims the predicate, and the property it then holds replaces it; a placeholder the property
	 * arrived without goes.
	 * @param data The data of the card.
	 * @param leadingRow The leading predicates.
	 * @returns The row.
	 */
	private _leadingPlaceholderEntry(data: StatementRowsData, leadingRow: LeadingRow): StatementRowEntry {
		const placeholderData = { ...data, property: undefined, predicateText: leadingRow.predicateText, predicate: leadingRow.predicates[0] };
		const placeholder = this._leadingPlaceholder?.isNew ? this._leadingPlaceholder : this._create(placeholderData);

		this._leadingPlaceholder = placeholder;
		placeholder.deliver(placeholderData);

		return { key: `row-${placeholder.id}`, editor: placeholder, isLeading: true };
	}

	/**
	 * The placeholder rows, kept across renders: a row for each placeholder the card offers whose
	 * predicate the resource does not have and that was not dismissed, and a row no longer offered
	 * while something typed into it is not written yet. A row whose value was written becomes the
	 * row of its property. A row writes its statement where its slot stands among the written ones.
	 * @param data The data of the card.
	 * @param slots The predicates of the slots of the placeholder rows, in order.
	 * @returns The rows, in the order they are offered.
	 */
	private _placeholderEntries(data: StatementRowsData, slots: readonly string[]): StatementRowEntry[] {
		const shown = new Set(data.properties.map(property => property.predicate.term.value));
		const rows = (data.placeholderRows ?? []).filter(row => !shown.has(row.predicate) && !this._editing.createdResources.isDismissed(data.subject, row.predicate));
		const offered = new Set(rows.map(row => row.predicate));

		for (const [editor, row] of this._placeholders) {
			if (!editor.isNew) {
				// The row wrote its value and shows its property now.
				this._placeholders.delete(editor);
			} else if (offered.has(row.predicate)) {
				continue;
			} else if (editor.state.dirty || editor.busy) {
				rows.push(row);
			} else {
				this._placeholders.delete(editor);
				this._editors = this._editors.filter(candidate => candidate !== editor);
			}
		}

		const editors = new Map(Array.from(this._placeholders, ([editor, row]) => [row.predicate, editor]));
		const written = new Set(data.properties.filter(property => property.values.some(value => !value.inferred)).map(property => property.predicate.term.value));

		return rows.map(row => {
			const rowData: StatementRowData = { ...data, property: undefined, predicateText: row.label, predicate: row.predicate, position: _slotPositionOf(row.predicate, slots, written) };
			const editor = editors.get(row.predicate) ?? this._create(rowData);

			this._placeholders.set(editor, row);
			editor.deliver(rowData);

			return { key: `row-${editor.id}`, editor, placeholder: row };
		});
	}

	/**
	 * Get the slots of the placeholder rows of the card, giving those it offers now for predicates
	 * the resource does not have yet their slots.
	 * @param data The data of the card.
	 * @returns The predicates of the slots, in order; none for a resource the form did not create.
	 */
	private _getSlots(data: StatementRowsData): readonly string[] {
		const created = this._editing.createdResources;

		if (data.placeholderRows) {
			const shown = new Set(data.properties.map(property => property.predicate.term.value));

			created.addSlots(data.subject, data.placeholderRows.map(row => row.predicate).filter(predicate => !shown.has(predicate)));
		}

		return created.getSlots(data.subject);
	}

	/**
	 * Find the row a property of a predicate goes to: the row that claims the predicate, else the
	 * row that holds it, which it still does while it waits for the property it claims.
	 * @param predicate The IRI of the predicate.
	 * @param candidates The rows not matched yet.
	 * @returns The row, or `undefined` when no row is the predicate's.
	 */
	private _editorFor(predicate: string, candidates: ReadonlySet<StatementRowEditor>): StatementRowEditor | undefined {
		const rows = Array.from(candidates);

		return rows.find(editor => editor.claimedPredicate === predicate)
			?? rows.find(editor => !editor.isNew && editor.state.stored.predicate === predicate);
	}

	/**
	 * Add a row.
	 * @param data The data of the row.
	 * @returns The editor of the row.
	 */
	private _create(data: StatementRowData): StatementRowEditor {
		const editor = new StatementRowEditor(this._nextId++, this._editing, this, data);

		this._editors.push(editor);

		return editor;
	}

	/**
	 * Tell the subscribers of a change.
	 */
	private _notify(): void {
		this._revision++;

		for (const listener of this._listeners) {
			listener();
		}
	}
}

/**
 * Order the rows of a card with the slots of its placeholder rows: the rows of the properties not
 * in a slot first, in document order; then a row per slot, the row of the property where its value
 * is written, else its placeholder row; then the placeholder rows without a slot.
 * @param entries The rows of the properties, in document order.
 * @param placeholders The placeholder rows.
 * @param slots The predicates of the slots, in order.
 * @returns The rows.
 */
function _inSlots(entries: readonly StatementRowEntry[], placeholders: readonly StatementRowEntry[], slots: readonly string[]): StatementRowEntry[] {
	const slotted = new Set(slots);
	const bySlot = new Map<string, StatementRowEntry>();

	for (const entry of [...entries, ...placeholders]) {
		const predicate = entry.placeholder?.predicate ?? entry.property?.predicate.term.value;

		if (predicate !== undefined && slotted.has(predicate) && !bySlot.has(predicate)) {
			bySlot.set(predicate, entry);
		}
	}

	const placed = new Set(bySlot.values());

	return [
		...entries.filter(entry => !placed.has(entry)),
		...slots.flatMap(predicate => bySlot.get(predicate) ?? []),
		...placeholders.filter(entry => !slotted.has(entry.placeholder!.predicate))
	];
}

/**
 * Where the statement of a placeholder row is written, so the document holds the statements of the
 * slots in their order: before the next slot whose statement is written, else after the last one
 * before it, else after the other statements.
 * @param predicate The IRI of the predicate of the row.
 * @param slots The predicates of the slots, in order.
 * @param written The predicates whose statements the document writes.
 * @returns The position, or `undefined` after the other statements.
 */
function _slotPositionOf(predicate: string, slots: readonly string[], written: ReadonlySet<string>): PropertyPosition | undefined {
	const index = slots.indexOf(predicate);

	if (index < 0) {
		return undefined;
	}

	const next = slots.slice(index + 1).find(slot => written.has(slot));

	if (next) {
		return { target: next, placement: 'before' };
	}

	const previous = slots.slice(0, index).reverse().find(slot => written.has(slot));

	return previous ? { target: previous, placement: 'after' } : undefined;
}

/**
 * Put a row for a new statement among the rows: next to the row of the predicate a position names,
 * else after the others.
 * @param entries The rows.
 * @param entry The row to put.
 * @param position Where it stands.
 */
function _insertAt(entries: StatementRowEntry[], entry: StatementRowEntry, position: PropertyPosition | undefined): void {
	const index = position ? entries.findIndex(candidate => candidate.property?.predicate.term.value === position.target) : -1;

	if (index < 0) {
		entries.push(entry);
	} else {
		entries.splice(position!.placement === 'after' ? index + 1 : index, 0, entry);
	}
}

/**
 * A property of no asserted values, as the row of a property with nothing but inferred values
 * edits it: the values asserted for it are added to none. The document does not write its
 * predicate, which the first value asserted writes, so it is taken as editable.
 * @param property The property.
 * @returns The property without its values, the same object for the same property.
 */
function _withoutValues(property: PredicateData): PredicateData {
	let empty = EMPTY_PROPERTIES.get(property);

	if (!empty) {
		empty = { ...property, predicate: { ...property.predicate, editable: true }, values: [] };
		EMPTY_PROPERTIES.set(property, empty);
	}

	return empty;
}
