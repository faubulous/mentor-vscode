import { describe, expect, it } from 'vitest';
import { createEditingControllerStub } from '@src/utilities/mocks/editing-host-fixtures';
import { OWL, RDF, RDFS, SKOS } from '@faubulous/mentor-rdf';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { TEST_NAMESPACES, TEST_SUBJECT, createIriView, createLiteralView, createProperty, createSampleCardBody, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { PredicateData } from '../form-editor-model';
import { TypedTermReader } from '../services/statement/typed-term-reader';
import { StatementRowEntry, StatementRows, StatementRowsData } from './statement-rows';
import { StatementRowEditor } from './statement-row-editor';
import { PropertyGroups } from './property-groups';

const reader = new TypedTermReader(TEST_NAMESPACES);
const SAMPLE = withAnchors(createSampleCardBody()).predicates;

/**
 * The groups of the label and of the logic, which the type leads.
 */
const GROUPS = new PropertyGroups([
	{ name: 'Naming', predicates: [RDFS.label, RDFS.comment] },
	{ name: 'Logic', predicates: [RDF.type, RDFS.subClassOf] }
], [RDF.type]);

/**
 * Make the data of a card.
 */
function dataOf(properties: readonly PredicateData[], version = 1, groups?: PropertyGroups): StatementRowsData {
	return { subject: TEST_SUBJECT, card: TEST_SUBJECT, properties, version, stale: false, reader, predicateTextOf: property => property.predicate.prefixedName ?? '', groups };
}

/**
 * The last of the rows of a card.
 */
function lastOf(entries: readonly StatementRowEntry[]): StatementRowEntry | undefined {
	return entries[entries.length - 1];
}

/**
 * Make the rows of a card whose writes go nowhere.
 */
function createRows(): StatementRows {
	return new StatementRows(createEditingControllerStub());
}

/**
 * Make the rows of the nested card of a blank node, which the type leads.
 */
function createBoxRows(): StatementRows {
	return new StatementRows(createEditingControllerStub(), { leadingRow: { predicates: [RDF.type], predicateText: 'a' } });
}

describe('StatementRows', () => {
	it('gives every editable property a row, and none for a new statement until one is asked for', () => {
		const entries = createRows().reconcile(dataOf(SAMPLE));

		expect(entries.map(entry => entry.property?.predicate.prefixedName ?? 'new')).toEqual(['rdf:type', 'rdfs:label', 'rdfs:subClassOf']);
		expect(entries.every(entry => entry.editor !== undefined)).toBe(true);
	});

	it('keeps the row of a predicate wherever its property moves', () => {
		const rows = createRows();
		const before = rows.reconcile(dataOf(SAMPLE));
		const after = rows.reconcile(dataOf([SAMPLE[2], SAMPLE[0], SAMPLE[1]], 2));

		expect(after[0].editor).toBe(before[2].editor);
		expect(after[0].key).toBe(before[2].key);
	});

	it('drops and retires the row of a property that went, and keeps the row open for a new statement', () => {
		const rows = createRows();
		const before = rows.reconcile(dataOf(SAMPLE));
		const label = before[1].editor!;
		const added = rows.addRow()!;

		label.inputLiteral(0, 'Oak');
		label.leave();

		const entries = rows.reconcile(dataOf([SAMPLE[0]], 2));

		expect(entries).toHaveLength(2);
		expect(entries[1].editor).toBe(added);
		expect(label.busy).toBe(false);
	});

	it('reads a property whose values cannot all be kept by their place, and names it as one the rows cannot edit', () => {
		const rows = createRows();
		const unanchored = createProperty('ex:p', [createIriView('ex:A', 'A')]);
		const entries = rows.reconcile(dataOf([unanchored, SAMPLE[1]]));

		expect(entries[0].editor).toBeUndefined();
		expect(rows.rowOf('http://example.org/p')).toBe('notEditable');
		expect(rows.rowOf(SAMPLE[1].predicate.term.termType === 'NamedNode' ? SAMPLE[1].predicate.term.value : '')).toBe(entries[1].editor);
	});

	it('opens a row for a new statement on request, once, and closes it when it is left empty', () => {
		const rows = createRows();

		expect(rows.addRow()).toBeUndefined();

		rows.reconcile(dataOf(SAMPLE));

		const added = rows.addRow()!;

		expect(rows.revision).toBe(1);
		expect(rows.addRow()).toBe(added);
		expect(lastOf(rows.reconcile(dataOf(SAMPLE)))?.editor).toBe(added);

		added.leave();

		expect(rows.revision).toBe(2);
		expect(rows.reconcile(dataOf(SAMPLE)).map(entry => entry.editor)).not.toContain(added);
	});

	it('puts a row for a new statement next to the row of the predicate it is asked for at, and moves it there while nothing is typed into it', () => {
		const rows = createRows();
		const entries = rows.reconcile(dataOf(SAMPLE));
		const [first, second] = entries.map(entry => entry.property!.predicate.term.value);
		const added = rows.addRow({ target: second, placement: 'before' })!;

		expect(rows.reconcile(dataOf(SAMPLE)).map(entry => entry.editor)).toEqual([entries[0].editor, added, ...entries.slice(1).map(entry => entry.editor)]);
		expect(rows.addRow({ target: first, placement: 'before' })).toBe(added);
		expect(rows.reconcile(dataOf(SAMPLE))[0].editor).toBe(added);
	});

	it('keeps a row opened on request once something is typed into it, and after Escape closes it', () => {
		const rows = createRows();

		rows.reconcile(dataOf(SAMPLE));

		const added = rows.addRow()!;

		added.inputPredicate('rdfs:comment');
		added.leave();

		expect(lastOf(rows.reconcile(dataOf(SAMPLE)))?.editor).toBe(added);

		added.revert();

		expect(rows.reconcile(dataOf(SAMPLE)).map(entry => entry.editor)).not.toContain(added);
	});

	it('leads the rows of a nested card with the type, wherever the type is written', () => {
		const entries = createBoxRows().reconcile(dataOf([SAMPLE[1], SAMPLE[2], SAMPLE[0]]));

		expect(entries.map(entry => [entry.property?.predicate.prefixedName ?? 'new', entry.isLeading === true])).toEqual([['rdf:type', true], ['rdfs:label', false], ['rdfs:subClassOf', false]]);
	});

	it('stands in for the type of an untyped node with a row of rdf:type, which Add property and leaving it leave alone', () => {
		const rows = createBoxRows();
		const entries = rows.reconcile(dataOf([SAMPLE[1]]));
		const placeholder = entries[0];

		expect(placeholder.isLeading).toBe(true);
		expect(placeholder.property).toBeUndefined();
		expect(placeholder.editor?.state.stored.predicate).toBe(RDF.type);
		expect(entries).toHaveLength(2);

		placeholder.editor!.leave();

		const added = rows.addRow();

		expect(added).not.toBe(placeholder.editor);
		expect(rows.reconcile(dataOf([SAMPLE[1]]))[0].editor).toBe(placeholder.editor);
	});

	it('writes the type picked in the row that stands in for it, which then holds the type that arrives', () => {
		const rows = createBoxRows();
		const editor = rows.reconcile(dataOf([SAMPLE[1]]))[0].editor!;

		editor.addValue(RdfDataFactory.namedNode(OWL.Class));
		editor.leave();

		expect(editor.takeEdit()).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDF.type, values: [{ kind: 'term', term: RdfDataFactory.namedNode(OWL.Class) }] }]);

		const entries = rows.reconcile(dataOf([SAMPLE[0], SAMPLE[1]], 2));

		expect(entries[0].editor).toBe(editor);
		expect(entries[0].property).toBe(SAMPLE[0]);
		expect(entries).toHaveLength(2);
	});

	it('edits the asserted values of a property only, and shows those inferred besides', () => {
		const inferredType = { ...createIriView('owl:NamedIndividual'), editable: false, inferred: true };
		const types = { ...SAMPLE[0], values: [...SAMPLE[0].values, inferredType] };
		const rows = createRows();
		const entry = rows.reconcile(dataOf([types, SAMPLE[1]]))[0];
		const editor = entry.editor!;

		expect(entry.property).toEqual(SAMPLE[0]);
		expect(entry.inferredValues).toEqual([inferredType]);
		expect(editor.state.draft.values).toHaveLength(1);

		editor.addValue(RdfDataFactory.namedNode(OWL.Thing));
		editor.leave();

		expect(editor.takeEdit()).toEqual([{
			op: 'setValues',
			subject: TEST_SUBJECT,
			predicate: RDF.type,
			values: [{ kind: 'existing', anchor: SAMPLE[0].values[0].anchor }, { kind: 'term', term: RdfDataFactory.namedNode(OWL.Thing) }]
		}]);
	});

	it('edits a property with nothing but inferred values as a row of no values, which asserted ones are added to', () => {
		const inferredValue = { ...createIriView('ex:Other'), editable: false, inferred: true };
		// The host writes no predicate of values only inferred, which it marks as not editable.
		const written = createProperty('rdfs:seeAlso', [inferredValue]);
		const inferred = { ...written, predicate: { ...written.predicate, editable: false } };
		const rows = createRows();
		const entries = rows.reconcile(dataOf([SAMPLE[1], inferred]));
		const row = rows.rowOf(RDFS.seeAlso) as StatementRowEditor;

		expect(entries[1]).toMatchObject({ property: { predicate: { term: inferred.predicate.term, editable: true }, values: [] }, editor: row, inferredValues: [inferredValue] });
		expect(row.isNew).toBe(false);
		// The same property comes for the same card, so the row is not delivered anew.
		expect(rows.reconcile(dataOf([SAMPLE[1], inferred]))[1].property).toBe(entries[1].property);

		row.addValue(RdfDataFactory.namedNode('http://example.org/Mine'));
		row.leave();

		expect(row.takeEdit()).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.seeAlso, values: [{ kind: 'term', term: RdfDataFactory.namedNode('http://example.org/Mine') }] }]);
	});

	it('shows the inferred type of an untyped node in the row that stands in for its type', () => {
		const inferredType = { ...createIriView('owl:Class'), editable: false, inferred: true };
		const entries = createBoxRows().reconcile(dataOf([SAMPLE[1], createProperty('rdf:type', [inferredType])]));

		expect(entries).toHaveLength(2);
		expect(entries[0]).toMatchObject({ isLeading: true, inferredValues: [inferredType] });
		expect(entries[0].editor?.state.stored.predicate).toBe(RDF.type);
	});

	it('sorts the rows into their groups, in document order within each, the type leading its group', () => {
		const entries = createBoxRows().reconcile(dataOf([SAMPLE[2], SAMPLE[1], SAMPLE[0]], 1, GROUPS));

		expect(entries.map(entry => [entry.property?.predicate.prefixedName ?? 'new', entry.isLeading === true])).toEqual([['rdfs:label', false], ['rdf:type', true], ['rdfs:subClassOf', false]]);
	});

	it('puts the row that stands in for a missing type where its group stands, and writes the type there', () => {
		const rows = createBoxRows();
		const entries = rows.reconcile(dataOf([SAMPLE[1], SAMPLE[2]], 1, GROUPS));
		const placeholder = entries[1];

		expect(placeholder.isLeading).toBe(true);
		expect(placeholder.property).toBeUndefined();

		placeholder.editor!.addValue(RdfDataFactory.namedNode(OWL.Class));
		placeholder.editor!.leave();

		expect(placeholder.editor!.takeEdit()).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDF.type, values: [{ kind: 'term', term: RdfDataFactory.namedNode(OWL.Class) }], position: { target: RDFS.subClassOf, placement: 'before' } }]);
	});

	it('writes the first statement of a predicate with the others of its group, unless it was asked for next to one of them', () => {
		const rows = createRows();

		rows.reconcile(dataOf(SAMPLE, 1, GROUPS));

		expect(rows.positionOf(RDFS.comment)).toEqual({ target: RDFS.label, placement: 'after' });
		expect(rows.positionOf(RDFS.comment, { target: RDFS.subClassOf, placement: 'after' })).toEqual({ target: RDFS.label, placement: 'after' });
		expect(rows.positionOf(RDFS.comment, { target: RDFS.label, placement: 'before' })).toEqual({ target: RDFS.label, placement: 'before' });
	});

	it('writes the first statement of a predicate where it was asked for, or after the others, where the card has no groups', () => {
		const rows = createRows();

		rows.reconcile(dataOf(SAMPLE));

		expect(rows.positionOf(RDFS.comment)).toBeUndefined();
		expect(rows.positionOf(RDFS.comment, { target: RDFS.subClassOf, placement: 'after' })).toEqual({ target: RDFS.subClassOf, placement: 'after' });
	});

	it('leads the rows of a card of the list with its most preferred label, and stands in for a missing one', () => {
		const label = createProperty('skos:prefLabel', [createLiteralView('Tree')]);
		const otherLabel = createProperty('rdfs:label', [createLiteralView('A tree')]);
		const rows = new StatementRows(createEditingControllerStub(), { leadingRow: { predicates: [SKOS.prefLabel, RDFS.label], predicateText: 'skos:prefLabel' } });
		const entries = rows.reconcile(dataOf(withAnchors(createTestCardBody([otherLabel, label])).predicates));

		expect(entries.map(entry => [entry.property?.predicate.prefixedName ?? 'new', entry.isLeading === true])).toEqual([['skos:prefLabel', true], ['rdfs:label', false]]);

		const unlabelled = new StatementRows(createEditingControllerStub(), { leadingRow: { predicates: [SKOS.prefLabel], predicateText: 'skos:prefLabel' } }).reconcile(dataOf([SAMPLE[0]]));

		expect(unlabelled.map(entry => entry.isLeading === true)).toEqual([true, false]);
		expect(unlabelled[0].editor?.state.stored.predicate).toBe(SKOS.prefLabel);
	});
});
