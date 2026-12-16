import { describe, expect, it } from 'vitest';
import { RDF, RDFS, XSD } from '@faubulous/mentor-rdf';
import { EXAMPLE_NAMESPACE as EX, createIriView, createListView, createLiteralView, createProperty, withAnchors, createTestCardBody } from '@src/utilities/mocks/statement-fixtures';
import { StatementValue } from '@src/services/editing/statement-value';
import { PredicateData, TermData } from '../form-editor-model';
import { StatementDraft } from './statement-draft';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';

/**
 * A property of `rdfs:label` with two literals and a resource, each with an anchor.
 */
function createLabelProperty(): PredicateData {
	return withAnchors(createTestCardBody([createProperty('rdfs:label', [createLiteralView('Tree', 'en'), createLiteralView('Baum', 'de'), createIriView('ex:Other')])])).predicates[0];
}

describe('StatementDraft', () => {
	it('reads a property as its predicate IRI and its written values', () => {
		const draft = StatementDraft.fromProperty(createLabelProperty());

		expect(draft.predicate).toBe(RDFS.label);
		expect(draft.values.map(value => value.kind)).toEqual(['written', 'written', 'written']);
		expect(draft.toStatementValues()).toEqual([{ kind: 'existing', anchor: 110 }, { kind: 'existing', anchor: 120 }, { kind: 'existing', anchor: 130 }]);
	});

	it('edits only properties whose predicate is written and whose values carry anchors', () => {
		const property = createLabelProperty();

		expect(StatementDraft.canEdit(property)).toBe(true);
		expect(StatementDraft.canEdit({ ...property, values: [createLiteralView('x')] })).toBe(false);
		expect(StatementDraft.canEdit({ ...property, predicate: { ...property.predicate, editable: false } })).toBe(false);
	});

	it('changes the text of a literal, keeping its tag, and restores the written value for its original text', () => {
		const stored = StatementDraft.fromProperty(createLabelProperty());
		const changed = stored.withLiteralText(0, 'Oak');

		expect(changed.values[0]).toMatchObject({ kind: 'term', term: RdfDataFactory.literal('Oak', 'en') });
		expect(changed.hasSameValues(stored)).toBe(false);
		expect(changed.withLiteralText(0, 'Tree').hasSameValues(stored)).toBe(true);
		expect(stored.withLiteralText(2, 'x')).toBe(stored);
		expect(changed.toStatementValues()[0]).toEqual({ kind: 'term', term: RdfDataFactory.literal('Oak', 'en') });
	});

	it('gives a literal another tag, keeping its text, and restores the written value for its original tag', () => {
		const stored = StatementDraft.fromProperty(createLabelProperty());
		const german = stored.withLiteralAnnotation(0, { language: 'de' });
		const typed = stored.withLiteralAnnotation(0, { datatype: XSD.string });

		expect(german.values[0]).toMatchObject({ kind: 'term', term: RdfDataFactory.literal('Tree', 'de') });
		expect(german.withLiteralAnnotation(0, { language: 'en' }).hasSameValues(stored)).toBe(true);
		expect(typed.values[0]).toMatchObject({ kind: 'term', term: RdfDataFactory.literal('Tree', RdfDataFactory.namedNode(XSD.string)) });
		expect(stored.withLiteralAnnotation(2, { language: 'de' })).toBe(stored);
	});

	it('moves a value to another place among the values, and changes nothing where it stays', () => {
		const stored = StatementDraft.fromProperty(createLabelProperty());
		const anchorsOf = (draft: StatementDraft) => draft.toStatementValues().map(value => value.kind === 'existing' ? value.anchor : undefined);

		expect(anchorsOf(stored.withValueMoved(2, 0))).toEqual([130, 110, 120]);
		expect(anchorsOf(stored.withValueMoved(0, 2))).toEqual([120, 130, 110]);
		expect(stored.withValueMoved(2, 0).hasSameValues(stored)).toBe(false);
		expect(stored.withValueMoved(1, 1)).toBe(stored);
		expect(stored.withValueMoved(0, 3)).toBe(stored);
	});

	it('moves several values together, in their order, to another place among the values', () => {
		const stored = StatementDraft.fromProperty(createLabelProperty());
		const anchorsOf = (draft: StatementDraft) => draft.toStatementValues().map(value => value.kind === 'existing' ? value.anchor : undefined);

		expect(anchorsOf(stored.withValuesMoved([1, 2], 0))).toEqual([120, 130, 110]);
		expect(anchorsOf(stored.withValuesMoved([2, 0], 1))).toEqual([120, 110, 130]);
		expect(stored.withValuesMoved([0, 1], 0)).toBe(stored);
		expect(stored.withValuesMoved([0, 1], 2)).toBe(stored);
		expect(stored.withValuesMoved([], 0)).toBe(stored);
	});

	it('adds pasted values where the caret stands, nodes and lists as new blank nodes that keep all they hold', () => {
		const stored = StatementDraft.fromProperty(createLabelProperty());
		const node: StatementValue = { kind: 'node', statements: [{ predicate: RDF.type, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}C`) }] }] };
		const list: StatementValue = { kind: 'list', items: [] };
		const pasted = stored.withValuesPasted([{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}A`) }, node, list], 1);

		expect(pasted.toStatementValues()).toEqual([{ kind: 'existing', anchor: 110 }, { kind: 'term', term: RdfDataFactory.namedNode(`${EX}A`) }, node, list, { kind: 'existing', anchor: 120 }, { kind: 'existing', anchor: 130 }]);
		// A pasted node is written as it is, though no type was chosen for it in the row.
		expect(pasted.withoutUntypedNodes()).toBe(pasted);
	});

	it('replaces a value with those read from the text of its expression, which keep their text', () => {
		const stored = StatementDraft.fromProperty(createLabelProperty());
		const node: StatementValue = { kind: 'node', statements: [{ predicate: RDF.type, values: [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}C`) }] }] };
		const expressions = [{ text: 'C', tokens: [] }, { text: 'A', tokens: [] }];
		const replaced = stored.withExpressionReplaced(stored.values[1], 1, [node, { kind: 'term', term: RdfDataFactory.namedNode(`${EX}A`) }], expressions, stored.values);

		expect(replaced.toStatementValues()).toEqual([{ kind: 'existing', anchor: 110 }, node, { kind: 'term', term: RdfDataFactory.namedNode(`${EX}A`) }, { kind: 'existing', anchor: 130 }]);
		expect(replaced.values[1]).toMatchObject({ node: { manchester: { text: 'C' } } });
		expect(stored.withExpressionReplaced(stored.values[2], 2, [{ kind: 'existing', anchor: 130 }], [{ text: 'x', tokens: [] }], stored.values).hasSameValues(stored)).toBe(true);
		expect(stored.withExpressionReplaced(stored.values[0], 0, [], [], stored.values).toStatementValues()).toEqual([{ kind: 'existing', anchor: 120 }, { kind: 'existing', anchor: 130 }]);
	});

	it('replaces the values the text of a row shows with those read from it, where the first stood, keeping the other values in their places', () => {
		const property = withAnchors(createTestCardBody([createProperty('rdfs:seeAlso', [createLiteralView('Tree'), createIriView('ex:A'), createLiteralView('Baum'), createIriView('ex:B')])])).predicates[0];
		const stored = StatementDraft.fromProperty(property);
		const [tree, a, baum, b] = stored.values;
		const c = RdfDataFactory.namedNode(`${EX}C`);
		const replaced = stored.withTextValuesReplaced([a, b], [{ kind: 'term', term: c }, { kind: 'existing', anchor: 120 }], [{ text: 'C', tokens: [] }, { text: 'A', tokens: [] }], stored.values);

		expect(replaced.toStatementValues()).toEqual([{ kind: 'existing', anchor: 110 }, { kind: 'term', term: c }, { kind: 'existing', anchor: 120 }, { kind: 'existing', anchor: 130 }]);
		expect(replaced.values[0]).toBe(tree);
		expect(replaced.values[3]).toBe(baum);
		// A row whose text showed no values takes the values read after the others.
		expect(StatementDraft.fromProperty({ ...property, values: property.values.slice(0, 1) }).withTextValuesReplaced([], [{ kind: 'term', term: c }], [{ text: 'C', tokens: [] }], []).toStatementValues()).toEqual([{ kind: 'existing', anchor: 110 }, { kind: 'term', term: c }]);
	});

	it('puts the values read for a value no longer among the values at its place', () => {
		const stored = StatementDraft.fromProperty(createLabelProperty());
		const left = stored.withNodeInserted(1);
		const node = left.values[1];
		const replaced = left.withoutUntypedNodes().withExpressionReplaced(node, 1, [{ kind: 'term', term: RdfDataFactory.namedNode(`${EX}A`) }], [{ text: 'A', tokens: [] }], stored.values);

		expect(replaced.toStatementValues()).toEqual([{ kind: 'existing', anchor: 110 }, { kind: 'term', term: RdfDataFactory.namedNode(`${EX}A`) }, { kind: 'existing', anchor: 120 }, { kind: 'existing', anchor: 130 }]);
	});

	it('gives values to the clipboard as copies of those written, and new ones as they are written', () => {
		const stored = StatementDraft.fromProperty(createLabelProperty()).withValueAppended(RdfDataFactory.namedNode(`${EX}New`)).withNodeAppended();

		expect(stored.toCopiedValues([1, 3, 4])).toEqual([{ kind: 'copy', anchor: 120 }, { kind: 'term', term: RdfDataFactory.namedNode(`${EX}New`) }]);
	});

	it('adds and removes values and takes a predicate', () => {
		const draft = StatementDraft.EMPTY.withPredicate(RDFS.comment).withValueAppended(RdfDataFactory.literal('x'));

		expect(StatementDraft.EMPTY.isComplete).toBe(false);
		expect(draft.isComplete).toBe(true);
		expect(draft.withoutValue(0).isComplete).toBe(false);
	});

	it('writes a list whose items are edited anew, its written items by their anchor, and keeps an unchanged list as it is written', () => {
		const list = createListView(500, [createIriView('ex:Agreement'), createIriView('ex:Balance')]);
		const draft = StatementDraft.fromProperty(createProperty('owl:intersectionOf', [list]));
		const [agreement, balance] = list.collection!.items;
		const edited = draft.withListItems(0, [{ kind: 'written', view: balance }, { kind: 'term', term: RdfDataFactory.namedNode(`${EX}Account`) }]);

		expect(draft.toStatementValues()).toEqual([{ kind: 'existing', anchor: 500 }]);
		expect(edited.toStatementValues()).toEqual([{ kind: 'list', items: [{ kind: 'existing', anchor: 520 }, { kind: 'term', term: RdfDataFactory.namedNode(`${EX}Account`) }] }]);
		expect(edited.hasSameValues(draft)).toBe(false);
		// The items are written at once, so a list delivered after the edit takes the items the document writes.
		expect(edited.rebasedOnto(draft).hasSameValues(draft)).toBe(true);
		expect(edited.withListItems(0, [{ kind: 'written', view: agreement }]).toStatementValues()).toEqual([{ kind: 'list', items: [{ kind: 'existing', anchor: 510 }] }]);

		const label = StatementDraft.fromProperty(createProperty('rdfs:label', [createLiteralView('x')]));

		// A value that is no list takes no items.
		expect(label.withListItems(0, [])).toBe(label);
	});

	it('compares values as terms, whatever object holds them', () => {
		const draft = new StatementDraft(RDFS.label, [{ kind: 'term', term: RdfDataFactory.literal('Oak', 'en') }]);
		const revived = new StatementDraft(RDFS.label, [{ kind: 'term', term: RdfDataFactory.fromTerm(RdfDataFactory.literal('Oak', 'en')) }]);
		const other = new StatementDraft(RDFS.label, [{ kind: 'term', term: RdfDataFactory.literal('Oak', 'de') }]);

		expect(draft.hasSameValues(revived)).toBe(true);
		expect(draft.hasSameValues(other)).toBe(false);
	});

	it('carries a draft over to the statement as written after an edit, by term and by the place of blank nodes', () => {
		const node: TermData = { term: RdfDataFactory.blankNode('n1'), editable: true, anchor: 1, nested: { term: RdfDataFactory.blankNode('n1'), propertyCount: 1 } };
		const before = new StatementDraft(RDFS.label, [{ kind: 'written', view: node }, { kind: 'term', term: RdfDataFactory.literal('Oak', 'en') }, { kind: 'term', term: RdfDataFactory.literal('1', RdfDataFactory.namedNode(XSD.integer)) }]);
		const after = withAnchors(createTestCardBody([createProperty('rdfs:label', [
			{ term: RdfDataFactory.blankNode('n7'), editable: true, nested: { term: RdfDataFactory.blankNode('n7'), propertyCount: 1 } },
			createLiteralView('Oak', 'en')
		])])).predicates[0];
		const rebased = before.rebasedOnto(StatementDraft.fromProperty(after));

		expect(rebased.values.map(value => value.kind)).toEqual(['written', 'written', 'term']);
		expect(rebased.toStatementValues()).toEqual([{ kind: 'existing', anchor: 110 }, { kind: 'existing', anchor: 120 }, { kind: 'term', term: RdfDataFactory.literal('1', RdfDataFactory.namedNode(XSD.integer)) }]);
		expect(rebased.hasSameValues(StatementDraft.fromProperty(after))).toBe(false);
	});

	it('neither writes nor compares a new blank node until its type is chosen, and writes it with its type', () => {
		const stored = StatementDraft.fromProperty(createLabelProperty());
		const draft = stored.withNodeAppended();
		const type = RdfDataFactory.namedNode(`${EX}Leaf`);

		expect(draft.hasSameValues(stored)).toBe(true);
		expect(new StatementDraft(RDFS.label, []).withNodeAppended().isComplete).toBe(false);
		expect(draft.toStatementValues()).toEqual(stored.toStatementValues());
		expect(draft.withoutUntypedNodes().values).toHaveLength(3);

		const typed = draft.withNodeType(3, type);

		expect(typed.hasSameValues(stored)).toBe(false);
		expect(typed.toStatementValues()[3]).toEqual({ kind: 'node', statements: [{ predicate: RDF.type, values: [{ kind: 'term', term: type }] }] });
		expect(typed.withoutUntypedNodes()).toBe(typed);
		expect(typed.withNodeType(0, type)).toBe(typed);
	});

	it('keeps a new blank node as it is when carried over, until an edit writing it was sent, and then finds it among the blank nodes', () => {
		const node: TermData = { term: RdfDataFactory.blankNode('b0'), editable: true, anchor: 140 };
		const typed = new StatementDraft(RDFS.label, []).withNodeAppended().withNodeType(0, RdfDataFactory.namedNode(`${EX}Leaf`));
		const written = new StatementDraft(RDFS.label, [{ kind: 'written', view: node }]);

		expect(typed.rebasedOnto(written).values[0]).toBe(typed.values[0]);
		expect(typed.withNodesSent(true).rebasedOnto(written).values[0]).toEqual({ kind: 'written', view: node });
		expect(typed.withNodesSent(true).rebasedOnto(new StatementDraft(RDFS.label, [])).values[0]).toMatchObject({ kind: 'term', node: { sent: false } });
	});

	it('adds a copy of a written value after it, written as a copy of its text and found among the blank nodes once sent', () => {
		const node: TermData = { term: RdfDataFactory.blankNode('b0'), editable: true, anchor: 140 };
		const copied: TermData = { term: RdfDataFactory.blankNode('b1'), editable: true, anchor: 160 };
		const draft = new StatementDraft(RDFS.label, [{ kind: 'written', view: node }]).withValueCopied(0);

		expect(draft.toStatementValues()).toEqual([{ kind: 'existing', anchor: 140 }, { kind: 'copy', anchor: 140 }]);
		expect(draft.isComplete).toBe(true);
		expect(draft.withValueCopied(1)).toBe(draft);

		const written = new StatementDraft(RDFS.label, [{ kind: 'written', view: node }, { kind: 'written', view: copied }]);

		expect(draft.withNodesSent(true).rebasedOnto(written).values).toEqual(written.values);
	});

	it('finds the blank nodes it started with a type among those the document writes once sent, but not copies of written ones', () => {
		const node: TermData = { term: RdfDataFactory.blankNode('b0'), editable: true, anchor: 140 };
		const copied: TermData = { term: RdfDataFactory.blankNode('b1'), editable: true, anchor: 160 };
		const started: TermData = { term: RdfDataFactory.blankNode('b2'), editable: true, anchor: 180 };
		const draft = new StatementDraft(RDFS.label, [{ kind: 'written', view: node }]).withValueCopied(0).withNodeAppended().withNodeType(2, RdfDataFactory.namedNode(`${EX}Leaf`));
		const written = new StatementDraft(RDFS.label, [{ kind: 'written', view: node }, { kind: 'written', view: copied }, { kind: 'written', view: started }]);

		expect(draft.getWrittenTypedNodes(written)).toEqual([]);
		expect(draft.withNodesSent(true).getWrittenTypedNodes(written)).toEqual([started.term]);
	});
});
