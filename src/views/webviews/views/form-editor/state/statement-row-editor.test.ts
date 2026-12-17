import { describe, expect, it, vi } from 'vitest';
import { createEditingControllerStub } from '@src/utilities/mocks/editing-host-fixtures';
import { RDF, RDFS, XSD } from '@faubulous/mentor-rdf';
import { EXAMPLE_NAMESPACE as EX, TEST_NAMESPACES, TEST_SUBJECT, createIriView, createLiteralView, createProperty, withAnchors, createTestCardBody } from '@src/utilities/mocks/statement-fixtures';
import { PredicateData, ResourceOptionData } from '../form-editor-model';
import { TypedTermReader } from '../services/statement/typed-term-reader';
import { EditWriter } from './edit-writer';
import { StatementRowData } from './statement-row-data';
import { StatementRowEditor } from './statement-row-editor';
import { StatementRowOwner } from './statement-row-owner';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

const reader = new TypedTermReader(TEST_NAMESPACES);

const SKOS = 'http://www.w3.org/2004/02/skos/core#';

const XSD_NAMESPACE = 'http://www.w3.org/2001/XMLSchema#';

/**
 * The option of `skos:prefLabel`, whose prefix the document of the tests does not declare.
 */
const PREF_LABEL: ResourceOptionData = {
	subject: RdfDataFactory.namedNode(`${SKOS}prefLabel`),
	label: 'preferred label',
	prefixedName: 'skos:prefLabel',
	source: 'workspace',
	missingPrefix: { prefix: 'skos', namespace: SKOS }
};

/**
 * The option of a term of SKOS, whose prefix the document of the tests does not declare.
 * @param localName The local name of the term.
 * @returns The option.
 */
function skosOption(localName: string): ResourceOptionData {
	return { ...PREF_LABEL, subject: RdfDataFactory.namedNode(`${SKOS}${localName}`), label: localName, prefixedName: `skos:${localName}` };
}

/**
 * The label property of the tests, anchored.
 */
const LABEL: PredicateData = withAnchors(createTestCardBody([{ ...createProperty('rdfs:label', [createLiteralView('Tree', 'en')]), predicate: { term: RdfDataFactory.namedNode(RDFS.label), prefixedName: 'rdfs:label', editable: true } }])).predicates[0];

/**
 * A property of `rdfs:seeAlso` with the resources A, B and C, anchored at 110, 120 and 130.
 */
const SEE_ALSO: PredicateData = withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createIriView('ex:A', 'A'), createIriView('ex:B', 'B'), createIriView('ex:C', 'C')])])).predicates[0];

/**
 * The values of the edit a row builds.
 */
function valuesOf(editor: StatementRowEditor): unknown {
	const [operation] = editor.takeEdit() ?? [];

	return operation?.op === 'setValues' ? operation.values : operation;
}

/**
 * A value the document writes, by its anchor.
 */
function existing(anchor: number) {
	return { kind: 'existing', anchor };
}

/**
 * A new resource of the example namespace.
 */
function resource(localName: string) {
	return { kind: 'term', term: RdfDataFactory.namedNode(`${EX}${localName}`) };
}

/**
 * A property of integers, each written at an anchor.
 * @param values The text and the anchor of each integer.
 */
function integersOf(...values: [string, number][]): PredicateData {
	return createProperty('ex:count', values.map(([text, anchor]) => ({ term: RdfDataFactory.literal(text, RdfDataFactory.namedNode(XSD.integer)), editable: true, anchor })));
}

/**
 * Make the data of a row.
 */
function dataOf(property: PredicateData | undefined, overrides: Partial<StatementRowData> = {}): StatementRowData {
	return { subject: TEST_SUBJECT, card: TEST_SUBJECT, property, predicateText: property ? 'rdfs:label' : '', version: 1, stale: false, reader, ...overrides };
}

/**
 * Make an editor whose writes are recorded rather than sent.
 * @param property The property of the row, or `'new'` for a row a new statement is typed into.
 * @param owner What the rows of the card answer.
 * @param data What the row is given besides its property.
 */
function createEditor(property: PredicateData | 'new' = LABEL, owner: Partial<StatementRowOwner> = {}, data: Partial<StatementRowData> = {}) {
	const requested: EditWriter[] = [];
	const editor = new StatementRowEditor(1, createEditingControllerStub(writer => requested.push(writer)), {
		rowOf: () => undefined,
		submitted: () => undefined,
		merged: () => undefined,
		abandoned: () => undefined,
		...owner
	}, dataOf(property === 'new' ? undefined : property, data));

	return { editor, requested };
}

describe('StatementRowEditor', () => {
	it('asks for a write when the row is left changed, and builds it when asked', () => {
		const { editor, requested } = createEditor();

		editor.inputLiteral(0, 'Oak');
		editor.leave();

		expect(requested).toEqual([editor]);
		expect(editor.takeEdit()).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'term', term: RdfDataFactory.literal('Oak', 'en') }] }]);
		expect(editor.ready).toBe(false);
	});

	it('removes a literal whose text was emptied when the row is left, rather than writing it empty', () => {
		const { editor } = createEditor();

		editor.inputLiteral(0, '');
		editor.leave();

		expect(editor.takeEdit()).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [] }]);
	});

	it('writes a literal as typing rests, but not one emptied, which only leaving the row removes', () => {
		const typed = createEditor();
		const emptied = createEditor();

		typed.editor.inputLiteral(0, 'Oak');
		typed.editor.confirmTyped();
		emptied.editor.inputLiteral(0, '');
		emptied.editor.confirmTyped();

		expect(typed.requested).toEqual([typed.editor]);
		expect(emptied.requested).toEqual([]);
	});

	it('hands a row for a new statement back to the card when it is left with nothing typed, and on Escape', () => {
		const abandoned = vi.fn();
		const { editor, requested } = createEditor('new', { abandoned });

		editor.leave();
		editor.revert();

		expect(abandoned.mock.calls).toEqual([[editor], [editor]]);
		expect(requested).toEqual([]);
	});

	it('removes its property with all values at once, as the remove button of a row does', () => {
		const { editor, requested } = createEditor();

		editor.removeProperty();

		expect(requested).toEqual([editor]);
		expect(editor.takeEdit()).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [] }]);
	});

	it('counts its property as removed from the moment the removal is asked for, until the edit is refused', () => {
		const { editor } = createEditor();

		expect(editor.isRemoved).toBe(false);

		editor.removeProperty();

		expect(editor.isRemoved).toBe(true);

		editor.takeEdit();
		editor.settle({ ok: false, problem: { kind: 'valueMoved' }, version: 1 });

		expect(editor.isRemoved).toBe(false);
	});

	it('writes a new blank node once its type is chosen, and drops one without a type when the row is left', () => {
		const typed = createEditor();
		const type = RdfDataFactory.namedNode(`${EX}Leaf`);

		typed.editor.addNode();
		typed.editor.setNodeType(1, type);
		typed.editor.leave();

		expect(typed.editor.takeEdit()).toEqual([{
			op: 'setValues',
			subject: TEST_SUBJECT,
			predicate: RDFS.label,
			values: [{ kind: 'existing', anchor: 110 }, { kind: 'node', statements: [{ predicate: RDF.type, values: [{ kind: 'term', term: type }] }] }]
		}]);

		const untyped = createEditor();

		untyped.editor.addNode();
		untyped.editor.leave();

		expect(untyped.requested).toEqual([]);
		expect(untyped.editor.state.draft.values).toHaveLength(1);
	});

	it('writes a copy of a written value after it at once, as Duplicate does', () => {
		const { editor, requested } = createEditor();

		editor.duplicateValue(0);

		expect(requested).toEqual([editor]);
		expect(editor.takeEdit()).toEqual([{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'existing', anchor: 110 }, { kind: 'copy', anchor: 110 }] }]);
	});

	it('takes the sent mark off a new blank node when the edit writing it is refused', () => {
		const { editor } = createEditor();

		editor.addNode();
		editor.setNodeType(1, RdfDataFactory.namedNode(`${EX}Leaf`));
		editor.leave();
		editor.takeEdit();

		expect(editor.state.draft.values[1]).toMatchObject({ node: { sent: true } });

		editor.settle({ ok: false, problem: { kind: 'valueMoved' }, version: 1 });

		expect(editor.state.draft.values[1]).toMatchObject({ node: { sent: false } });
	});

	it('waits for the version an applied edit produced, then carries what was typed meanwhile over to it', () => {
		const { editor } = createEditor();

		editor.inputLiteral(0, 'Oak');
		editor.leave();
		editor.takeEdit();
		editor.settle({ ok: true, version: 2 });
		editor.inputLiteral(0, 'Elm');

		expect(editor.ready).toBe(false);

		const delivered = { ...LABEL, values: [{ ...createLiteralView('Oak', 'en'), anchor: 500 }] };

		editor.deliver(dataOf(delivered, { version: 2 }));

		expect(editor.ready).toBe(true);
		expect(editor.state.stored.values).toEqual([{ kind: 'written', view: delivered.values[0] }]);
		expect(editor.state.draft.values).toEqual([{ kind: 'term', term: RdfDataFactory.literal('Elm', 'en') }]);
	});

	it('starts over from a delivered property when nothing typed is pending', () => {
		const { editor } = createEditor();
		const delivered = { ...LABEL, values: [{ ...createLiteralView('Baum', 'de'), anchor: 700 }] };

		editor.deliver(dataOf(delivered, { version: 2 }));

		expect(editor.state.dirty).toBe(false);
		expect(editor.state.draft.values).toEqual([{ kind: 'written', view: delivered.values[0] }]);
	});

	it('is not ready while its data is stale', () => {
		const { editor } = createEditor();

		editor.deliver(dataOf(LABEL, { stale: true }));

		expect(editor.ready).toBe(false);
	});

	it('keeps what was typed and shows the reason when the host refuses the edit', () => {
		const { editor } = createEditor();

		editor.inputLiteral(0, 'Oak');
		editor.leave();
		editor.takeEdit();
		editor.settle({ ok: false, problem: { kind: 'valueMoved' }, version: 1 });

		expect(editor.ready).toBe(true);
		expect(editor.wantsToWrite).toBe(false);
		expect(editor.state.rejection).toEqual({ kind: 'refused', problem: { kind: 'valueMoved' } });
		expect(editor.state.draft.values[0]).toMatchObject({ kind: 'term' });

		editor.dismissRejection();

		expect(editor.state.rejection).toBeUndefined();
	});

	it('keeps a literal its datatype does not take in the form when the row is left, and writes nothing until it is reverted', () => {
		const { editor, requested } = createEditor(integersOf(['42', 10]));

		editor.inputLiteral(0, '4.5');

		expect(editor.unfittingLiterals).toEqual(new Set([0]));

		editor.leave();

		expect(editor.state.dirty).toBe(true);
		expect(editor.state.draft.values[0]).toMatchObject({ kind: 'term', term: { value: '4.5' } });
		expect(requested).toEqual([]);

		editor.revertValue(0);

		expect(editor.state.dirty).toBe(false);
		expect(editor.unfittingLiterals.size).toBe(0);
	});

	it('puts a literal its datatype does not take back to the value it replaces after a new snapshot, by the new anchor of that value, and writes nothing', () => {
		const { editor, requested } = createEditor(integersOf(['42', 10], ['7', 20]));

		editor.inputLiteral(0, '4.5');
		editor.leave();
		editor.deliver(dataOf(integersOf(['42', 11], ['7', 21]), { version: 2 }));

		expect(editor.state.draft.values[0]).toMatchObject({ kind: 'term', term: { value: '4.5' } });

		editor.revertValue(0);

		expect(editor.state.draft.values[0]).toMatchObject({ kind: 'written', view: { anchor: 11 } });
		expect(editor.state.dirty).toBe(false);

		editor.leave();

		expect(requested).toEqual([]);
	});

	it.each([
		['moving values', (editor: StatementRowEditor) => editor.moveValue(1, 0)],
		['pasting values', (editor: StatementRowEditor) => editor.pasteValues([{ kind: 'term', term: RdfDataFactory.literal('9', RdfDataFactory.namedNode(XSD.integer)) }])],
		['appending values', (editor: StatementRowEditor) => editor.appendValues([{ kind: 'term', term: RdfDataFactory.literal('9', RdfDataFactory.namedNode(XSD.integer)) }])],
		['duplicating a value', (editor: StatementRowEditor) => editor.duplicateValue(1)]
	])('writes nothing on %s while a literal its datatype does not take is kept, and all of it once the literal is fixed', (_name, change) => {
		const { editor, requested } = createEditor(integersOf(['42', 10], ['7', 20]));

		editor.inputLiteral(0, '4.5');
		editor.leave();
		change(editor);

		expect(requested).toEqual([]);
		expect(editor.takeEdit()).toBeUndefined();

		editor.inputLiteral([...editor.unfittingLiterals][0], '5');
		editor.leave();

		expect(requested).toHaveLength(1);
		expect(valuesOf(editor)).toContainEqual({ kind: 'term', term: RdfDataFactory.literal('5', RdfDataFactory.namedNode(XSD.integer)) });
	});

	it('builds no edit that writes a literal its datatype does not take, though a write was asked for before it was typed', () => {
		const { editor, requested } = createEditor(integersOf(['42', 10], ['7', 20]));

		editor.moveValue(1, 0);
		editor.inputLiteral(1, '4.5');

		expect(requested).toHaveLength(1);
		expect(editor.takeEdit()).toBeUndefined();
	});

	it('removes a new literal its datatype does not take when it is reverted, as it replaces no value', () => {
		const { editor } = createEditor(LABEL);

		editor.inputMissingLiteral('', 'x');
		editor.pickLiteralAnnotation(1, { datatype: XSD.integer });

		expect(editor.unfittingLiterals).toEqual(new Set([1]));

		editor.revertValue(1);

		expect(editor.state.draft.values).toHaveLength(1);
	});

	it('claims the predicate a rename writes', () => {
		const { editor } = createEditor();

		editor.inputPredicate('rdfs:comment');
		editor.commitPredicate();

		expect(editor.takeEdit()).toEqual([{ op: 'setPredicate', subject: TEST_SUBJECT, predicate: RDFS.label, newPredicate: RDFS.comment }]);
		expect(editor.claimedPredicate).toBe(RDFS.comment);
	});

	it('keeps the predicate where its field is left with the label it started with, which names no predicate', () => {
		const { editor, requested } = createEditor(LABEL, {}, { predicateText: 'label' });

		editor.commitPredicate();
		editor.leave();

		expect(editor.state.problem).toBeUndefined();
		expect(requested).toEqual([]);
	});

	it('shows a picked predicate by its label, writes it and declares the prefix the document lacks with it, once', () => {
		const { editor } = createEditor();

		editor.pickPredicate(PREF_LABEL);

		expect(editor.state.predicateText).toBe('preferred label');
		expect(editor.takeEdit()).toEqual([
			{ op: 'declarePrefix', prefix: 'skos', namespace: SKOS },
			{ op: 'setPredicate', subject: TEST_SUBJECT, predicate: RDFS.label, newPredicate: `${SKOS}prefLabel` }
		]);

		editor.settle({ ok: false, problem: { kind: 'staleVersion' }, version: 1 });
		editor.commitPredicate();

		expect(editor.takeEdit()).toEqual([{ op: 'setPredicate', subject: TEST_SUBJECT, predicate: RDFS.label, newPredicate: `${SKOS}prefLabel` }]);
	});

	it('writes a new statement of a picked predicate with the declaration of its prefix', () => {
		const { editor } = createEditor('new');

		editor.pickPredicate(PREF_LABEL);
		editor.startLiteral('Oak');
		editor.leave();

		expect(editor.takeEdit()).toEqual([
			{ op: 'declarePrefix', prefix: 'skos', namespace: SKOS },
			{ op: 'setValues', subject: TEST_SUBJECT, predicate: `${SKOS}prefLabel`, values: [{ kind: 'term', term: RdfDataFactory.literal('Oak') }] }
		]);
	});

	it('writes picked values with the declaration of the prefix they share, once', () => {
		const { editor } = createEditor();

		editor.pickValue(skosOption('Concept'));
		editor.pickValue(skosOption('ConceptScheme'));
		editor.leave();

		expect(editor.takeEdit()).toEqual([
			{ op: 'declarePrefix', prefix: 'skos', namespace: SKOS },
			{
				op: 'setValues',
				subject: TEST_SUBJECT,
				predicate: RDFS.label,
				values: [{ kind: 'existing', anchor: 110 }, { kind: 'term', term: RdfDataFactory.namedNode(`${SKOS}Concept`) }, { kind: 'term', term: RdfDataFactory.namedNode(`${SKOS}ConceptScheme`) }]
			}
		]);
	});

	it('writes a new blank node with the declaration of the prefix of its picked type', () => {
		const { editor } = createEditor();

		editor.addNode();
		editor.pickNodeType(1, skosOption('Concept'));
		editor.leave();

		expect(editor.takeEdit()?.[0]).toEqual({ op: 'declarePrefix', prefix: 'skos', namespace: SKOS });
	});

	it('writes a literal with a datatype picked from the workspace and the declaration of its prefix', () => {
		const { editor } = createEditor();

		editor.inputLiteral(0, '2026-11-18T12:00:00Z');
		editor.pickLiteralAnnotation(0, { datatype: XSD.dateTime }, { prefix: 'xsd', namespace: XSD_NAMESPACE });
		editor.leave();

		expect(editor.takeEdit()).toEqual([
			{ op: 'declarePrefix', prefix: 'xsd', namespace: XSD_NAMESPACE },
			{ op: 'setValues', subject: TEST_SUBJECT, predicate: RDFS.label, values: [{ kind: 'term', term: RdfDataFactory.literal('2026-11-18T12:00:00Z', RdfDataFactory.namedNode(XSD.dateTime)) }] }
		]);
	});

	it('gives a literal a picked language in place of its datatype, and a plain string neither', () => {
		const { editor } = createEditor();

		editor.pickLiteralAnnotation(0, { language: 'de-DE' });

		expect(editor.state.draft.values[0]).toMatchObject({ kind: 'term', term: RdfDataFactory.literal('Tree', 'de-DE') });

		editor.pickLiteralAnnotation(0, {});

		expect(editor.state.draft.values[0]).toMatchObject({ kind: 'term', term: RdfDataFactory.literal('Tree') });
	});

	it('declares no prefix for a picked value that is removed before the row is written', () => {
		const { editor } = createEditor();

		editor.pickValue(skosOption('Concept'));
		editor.removeValue(1);
		editor.inputLiteral(0, 'Oak');
		editor.leave();

		expect(editor.takeEdit()?.map(operation => operation.op)).toEqual(['setValues']);
	});

	it('reads the predicate field anew once something else is typed over a pick', () => {
		const { editor } = createEditor('new');

		editor.pickPredicate(PREF_LABEL);
		editor.inputPredicate('rdfs:comment');
		editor.commitPredicate();

		expect(editor.state.draft.predicate).toBe(RDFS.comment);
	});

	it('hands a new statement of a predicate the card shows to the row of that predicate', () => {
		const target = createEditor().editor;
		const merged: StatementRowEditor[] = [];
		const { editor } = createEditor('new', { rowOf: () => target, merged: row => merged.push(row) });

		editor.inputPredicate('rdfs:label');
		editor.commitPredicate();
		editor.startLiteral('Baum');
		editor.leave();

		expect(editor.isOpen).toBe(false);
		expect(editor.takeEdit()).toBeUndefined();
		expect(merged).toEqual([editor]);
		expect(target.state.draft.values).toHaveLength(2);
		expect(target.wantsToWrite).toBe(true);
	});

	it('refuses a new statement of a predicate whose row only reads', () => {
		const { editor } = createEditor('new', { rowOf: () => 'notEditable' });

		editor.inputPredicate('rdfs:label');
		editor.commitPredicate();
		editor.startLiteral('Baum');
		editor.leave();

		expect(editor.takeEdit()).toBeUndefined();
		expect(editor.state.rejection).toEqual({ kind: 'predicateNotEditable', predicate: RDFS.label });
		expect(editor.isOpen).toBe(true);
	});

	it('is busy from the write it asks for until the data the edit produced arrived', () => {
		const { editor } = createEditor();

		expect(editor.busy).toBe(false);

		editor.inputLiteral(0, 'Oak');
		editor.leave();

		expect(editor.busy).toBe(true);

		editor.takeEdit();
		editor.settle({ ok: true, version: 2 });

		expect(editor.busy).toBe(true);

		editor.deliver(dataOf({ ...LABEL, values: [{ ...createLiteralView('Oak', 'en'), anchor: 500 }] }, { version: 2 }));

		expect(editor.busy).toBe(false);
	});

	it('waits for nothing once retired, not even for an edit that was on its way', () => {
		const { editor } = createEditor();

		editor.inputLiteral(0, 'Oak');
		editor.leave();
		editor.takeEdit();
		editor.retire();
		editor.settle({ ok: true, version: 2 });

		expect(editor.busy).toBe(false);
	});

	it('puts text typed into a gap among the values there, when Enter takes it and when the row is left', () => {
		const { editor } = createEditor(SEE_ALSO);

		editor.inputPending('ex:D', { kind: 'insert', index: 1 });
		editor.commitPending();
		editor.inputPending('ex:E', { kind: 'insert', index: 0 });
		editor.leave();

		expect(valuesOf(editor)).toEqual([resource('E'), existing(110), resource('D'), existing(120), existing(130)]);
	});

	it('puts a term picked into the gap it was picked in', () => {
		const { editor } = createEditor(SEE_ALSO);

		editor.pickValue({ subject: RdfDataFactory.namedNode(`${EX}D`), label: 'D', prefixedName: 'ex:D', source: 'document' }, { kind: 'insert', index: 0 });
		editor.leave();

		expect(valuesOf(editor)).toEqual([resource('D'), existing(110), existing(120), existing(130)]);
	});

	it('edits a value in place: the text taken replaces it, its emptied text removes it, and giving the edit up keeps it', () => {
		const { editor } = createEditor(SEE_ALSO);

		editor.editValue(1, 'ex:B');

		expect(editor.state.pendingText).toBe('ex:B');

		editor.inputPending('ex:X');
		editor.commitPending();
		editor.editValue(0, 'ex:A');
		editor.inputPending('');
		editor.commitPending();
		editor.editValue(1, 'ex:C');
		editor.cancelPending();

		expect(editor.state.pendingText).toBe('');
		expect(editor.state.pendingTarget).toBeUndefined();

		editor.leave();

		expect(valuesOf(editor)).toEqual([resource('X'), existing(130)]);
	});

	it('keeps a value edited in place whose label is taken as it is, though the label names no resource', () => {
		const { editor, requested } = createEditor(SEE_ALSO);

		editor.editValue(1, 'Second resource');
		editor.commitPending();
		editor.leave();

		expect(editor.state.problem).toBeUndefined();
		expect(editor.state.pendingTarget).toBeUndefined();
		expect(requested).toEqual([]);
	});

	it('takes the text of a value edited in place where it goes when the row is left, and keeps it with its problem where it names nothing', () => {
		const { editor } = createEditor(SEE_ALSO);

		editor.editValue(2, 'ex:C');
		editor.inputPending('not a name');
		editor.leave();

		expect(editor.state.problem).toEqual({ kind: 'notAName' });
		expect(editor.state.pendingTarget).toEqual({ kind: 'replace', index: 2 });

		editor.inputPending('ex:Y');
		editor.leave();

		expect(valuesOf(editor)).toEqual([existing(110), existing(120), resource('Y')]);
	});

	it('removes several values at once, as removing a selection does', () => {
		const { editor } = createEditor(SEE_ALSO);

		editor.removeValues([0, 2]);
		editor.leave();

		expect(valuesOf(editor)).toEqual([existing(120)]);
	});
});
