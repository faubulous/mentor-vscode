import { QuadContext } from '@faubulous/mentor-rdf-parsers';
import { BlankNode, Literal, NamedNode, Quad, Quad_Object, Quad_Subject, Term } from '@rdfjs/types';
import { OWL, RDF, Uri } from '@faubulous/mentor-rdf';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { termToString } from 'rdf-string';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { getIconContextOf } from '@src/utilities/resource-icon';
import { DEFAULT_ICON, getSubjectIconName } from '@src/utilities/subject-icon';
import { createSyntheticToken, getTokenPosition, hasSourcePosition } from '@src/utilities/tokens';
import {
	DocumentPosition,
	NestedResourceData,
	PredicateData,
	ResourceCardBodyData,
	ResourceCardSummaryData,
	ResourceListItemData,
	ResourcePillData,
	TermData
} from '@src/services/resource/resource-card-data';
import { AnnotationResolver } from './annotation-resolver';
import { CollectionItem, ResourceIndex, ResourceIndexEntry, ResourceIndexOptions, getEntry, isCollectionChainPredicate, typeIrisOf } from './resource-index';
import { getCommentRunLines, getCommentLines } from './comment-attribution';
import { ClassExpressionKind } from '@src/services/vocabulary/predicate-range';

/**
 * How many values of a statement the summary of a blank node names before it cuts them off.
 */
const MAX_SUMMARY_VALUES = 5;

/**
 * What the summary of a blank node shows for a value it does not name.
 */
const SUMMARY_ELLIPSIS = '…';

/**
 * The display text of a term, with the language it was read in.
 */
interface ResolvedLabel {
	/**
	 * The text.
	 */
	text: string;

	/**
	 * The language tag of the text, when it was read from a language tagged literal.
	 */
	language?: string;
}

/**
 * Builds what the webview shows of the indexed resources: the rows of the resource list, the
 * properties of an open resource, and the predicates they are written with.
 */
export class ResourceViewBuilder {
	private readonly _annotations: AnnotationResolver;

	/**
	 * The pills of the types named so far, by IRI: a document names few types for many resources.
	 */
	private readonly _typePills = new Map<string, ResourcePillData>();

	/**
	 * Create a builder for the resources of a document.
	 * @param _index The resource index of the document.
	 * @param _context The document context, used to resolve labels and prefixes.
	 * @param _options Options controlling how the views are built.
	 */
	constructor(
		private readonly _index: ResourceIndex,
		private readonly _context: IDocumentContext,
		private readonly _options: ResourceIndexOptions = {}
	) {
		this._annotations = new AnnotationResolver(_context.predicates.label, _context.predicates.description, _context.activeLanguageTag);
	}

	/**
	 * Build the list row of a resource. The row is described only with what the document states,
	 * as looking every resource up in the store costs a rebuild of a large document dearly.
	 * @param entry The resource.
	 * @returns The list item.
	 */
	buildListItem(entry: ResourceIndexEntry): ResourceListItemData {
		const typeIris = typeIrisOf(entry);
		const types = this._resolveTypes(typeIris);
		const primaryType = _primaryTypeIndex(typeIris);
		const label = this._resolveLabel(entry.term);
		const prefixedName = this._toPrefixedName(entry.term);

		return {
			subject: entry.term,
			label: label.text,
			description: this._annotations.findDescription(entry)?.text,
			prefixedName,
			localPart: _localPartOf(entry.term, prefixedName),
			iconName: this._resolveIconName(entry, typeIris),
			typeIri: typeIris[primaryType],
			typeLabel: types?.[primaryType].label,
			types,
			inferredTypes: this._resolveInferredTypes(entry, typeIris),
			position: _positionOf(entry),
			propertyCount: _countProperties(entry),
			hasLabel: this._annotations.findLabel(entry) !== undefined,
			summary: entry.term.termType === 'BlankNode' && !label.text ? this._summaryOf(entry) : undefined,
			comments: entry.nested ? undefined : this._commentRunsOf(entry)
		};
	}

	/**
	 * Build the property rows of a resource, grouping the statements by predicate in document
	 * order. Nested blank node objects are linked to their own entry so the webview can render
	 * them inline or as a placeholder.
	 * @param entry The resource.
	 * @returns The statements about the resource.
	 */
	buildCardBody(entry: ResourceIndexEntry): ResourceCardBodyData {
		const groups = this._collectProperties(entry);
		const predicates = this._withInferredValues(groups, this._options.inferredQuadsOf?.(entry.term) ?? []);

		return {
			subject: entry.term,
			predicates: predicates.map(group => this._withClassExpressions(this._withRange(group, entry))),
			// A resource of its own shows them above its card, where they were written; a node
			// written inside another has no card of its own to stand outside of.
			leadingComments: entry.nested ? getCommentLines(this._index.comments.resourceComments(entry.term)) : undefined,
			endComments: getCommentLines(this._index.comments.endComments(entry.term))
		};
	}

	/**
	 * Name the statements of a blank node without a label, which name it in the title bar of its
	 * card: each predicate once, in the order written, with the labels of its values.
	 * @param entry The blank node.
	 * @returns The statements.
	 */
	private _summaryOf(entry: ResourceIndexEntry): ResourceCardSummaryData[] {
		const statements = new Map<string, ResourceCardSummaryData>();

		for (const quad of entry.quads) {
			const predicateIri = quad.predicate.value;

			if (isCollectionChainPredicate(predicateIri)) {
				continue;
			}

			let statement = statements.get(predicateIri);

			if (!statement) {
				statement = { predicate: this._resolveLabel(quad.predicate as NamedNode).text, values: [] };
				statements.set(predicateIri, statement);
			}

			statement.values.push(...this._summaryValuesOf(quad.object as NamedNode | BlankNode | Literal));
		}

		return Array.from(statements.values(), statement => ({ ...statement, values: _limitSummaryValues(statement.values) }));
	}

	/**
	 * Name a value in the summary of a blank node: a resource or a literal by its label, a
	 * collection by its items, and a blank node by an ellipsis, as it has no name of its own.
	 * @param term The value.
	 * @returns The labels.
	 */
	private _summaryValuesOf(term: NamedNode | BlankNode | Literal): string[] {
		if (term.termType !== 'BlankNode') {
			return [this._resolveLabel(term).text];
		}

		const items = this._index.collections.get(termToString(term));

		if (!items) {
			return [SUMMARY_ELLIPSIS];
		}

		return items.map(item => item.term.termType === 'BlankNode' ? SUMMARY_ELLIPSIS : this._resolveLabel(item.term as NamedNode | Literal).text);
	}

	/**
	 * The comments written above a resource of its own, which stand above its card.
	 * @param entry The resource.
	 * @returns The lines of each run, or `undefined` when there are none.
	 */
	private _commentRunsOf(entry: ResourceIndexEntry): string[][] | undefined {
		const runs = getCommentRunLines(this._index.comments.resourceComments(entry.term));

		return runs.length > 0 ? runs : undefined;
	}

	/**
	 * Add the statements the reasoner infers about a resource to its properties, marked as inferred
	 * and read-only, as no document writes them: each value after the asserted values of its
	 * predicate, and the predicates only inferred after the asserted ones.
	 * @param groups The properties the statements of the resource assert.
	 * @param inferred The statements inferred about the resource, which none of those assert.
	 * @returns The properties.
	 */
	private _withInferredValues(groups: readonly PredicateData[], inferred: readonly Quad[]): PredicateData[] {
		if (inferred.length === 0) {
			return [...groups];
		}

		const properties = new Map(groups.map(group => [group.predicate.term.value, { ...group, values: [...group.values] }]));

		for (const quad of inferred) {
			const predicateIri = quad.predicate.value;

			if (isCollectionChainPredicate(predicateIri)) {
				continue;
			}

			let property = properties.get(predicateIri);

			if (!property) {
				property = { predicate: this._toTermView(quad.predicate as NamedNode, createSyntheticToken()), values: [] };
				properties.set(predicateIri, property);
			}

			const value = this._decorateValue(this._toTermView(quad.object, createSyntheticToken()), quad.object, true);

			property.values.push({ ...value, inferred: true });
		}

		return Array.from(properties.values());
	}

	/**
	 * Add what values the predicate of a property takes for the resource, where it is known.
	 * @param property The property.
	 * @param entry The resource.
	 * @returns The property with its range.
	 */
	private _withRange(property: PredicateData, entry: ResourceIndexEntry): PredicateData {
		const predicate = property.predicate.term;
		const range = predicate.termType === 'NamedNode' ? this._options.resolvePredicateRange?.(predicate.value, entry) : undefined;

		return range ? { ...property, range } : property;
	}

	/**
	 * Add to the values of a property how the text of its values writes them: the resources by
	 * their names, and where the predicate takes class expressions or data ranges, each blank node
	 * by its expression in the Manchester syntax, where it can.
	 * @param property The property, with its range.
	 * @returns The property with the names and expressions of its values.
	 */
	private _withClassExpressions(property: PredicateData): PredicateData {
		const kind = property.range?.classExpression;
		const { writeNames, writeClassExpression } = this._options;
		const resources = property.values.flatMap(value => value.term.termType === 'NamedNode' ? [value.term.value] : []);
		const names = writeNames && resources.length > 0 ? writeNames(resources, this._context) : [];
		let resourceIndex = 0;

		return {
			...property,
			values: property.values.map(value => {
				if (value.term.termType === 'NamedNode') {
					return writeNames ? { ...value, manchester: names[resourceIndex++] } : value;
				}

				return kind && writeClassExpression ? this._withClassExpression(value, kind) : value;
			})
		};
	}

	/**
	 * Add to a blank node how the Manchester syntax writes it, where it is a well-formed expression
	 * written inline, of nodes held nowhere else and without comments, as the text would hide them.
	 * @param value The value.
	 * @param kind Whether it is a class expression or a data range.
	 * @returns The value with its expression, or as it is where it has none.
	 */
	private _withClassExpression(value: TermData, kind: ClassExpressionKind): TermData {
		if (value.comments || value.term.termType === 'Literal') {
			return value;
		}

		const visited: ResourceIndexEntry[] = [];
		let complete = true;
		const statementsOf = (node: BlankNode): readonly Quad[] => {
			const entry = getEntry(this._index, node);

			if (!entry) {
				complete = false;

				return [];
			}

			visited.push(entry);

			return entry.quads;
		};
		const manchester = this._options.writeClassExpression!(value.term, statementsOf, kind, this._context);

		if (!manchester || !complete || visited.some(entry => !entry.nested || this._hasComments(entry))) {
			return value;
		}

		return { ...value, manchester };
	}

	/**
	 * Whether comments are written about a resource: above or after it, or about its properties
	 * or values.
	 * @param entry The resource.
	 * @returns Whether there are any.
	 */
	private _hasComments(entry: ResourceIndexEntry): boolean {
		const comments = this._index.comments;
		const term = entry.term;

		if (comments.resourceComments(term).length > 0 || comments.endComments(term).length > 0) {
			return true;
		}

		return entry.quads.some(quad => {
			const predicate = quad.predicate.value;
			const valueComments = hasSourcePosition(quad.objectToken) ? comments.valueComments(term, predicate, quad.objectToken.startOffset) : [];

			return comments.propertyComments(term, predicate).length > 0 || valueComments.length > 0;
		});
	}

	/**
	 * Group the statements of a resource by predicate in document order, with the comments written
	 * about each property and each value.
	 * @param entry The resource.
	 * @returns The property rows.
	 */
	private _collectProperties(entry: ResourceIndexEntry): PredicateData[] {
		const groups = new Map<string, PredicateData>();
		const comments = this._index.comments;

		for (const quad of entry.quads) {
			const predicateIri = quad.predicate.value;

			if (isCollectionChainPredicate(predicateIri)) {
				continue;
			}

			let group = groups.get(predicateIri);

			if (!group) {
				const propertyComments = getCommentLines(comments.propertyComments(entry.term, predicateIri));

				group = { predicate: this._toTermView(quad.predicate, quad.predicateToken), values: [], ...(propertyComments ? { comments: propertyComments } : {}) };
				groups.set(predicateIri, group);
			}

			const value = this._toObjectTermView(quad);
			const valueComments = hasSourcePosition(quad.objectToken) ? getCommentLines(comments.valueComments(entry.term, predicateIri, quad.objectToken.startOffset)) : undefined;

			group.values.push(valueComments ? { ...value, comments: valueComments } : value);
		}

		return Array.from(groups.values());
	}

	/**
	 * Build the view of a predicate the document does not state for a resource yet, resolved as
	 * the predicates of its rows are, so the two are named alike.
	 * @param iri The IRI of the predicate.
	 * @returns The view of the predicate.
	 */
	buildPredicateView(iri: string): TermData {
		const term = RdfDataFactory.namedNode(iri);
		const label = this._resolveLabel(term);

		return { term, label: label.text, prefixedName: this._toPrefixedName(term), editable: true };
	}

	/**
	 * Build the view of a term written at a token.
	 * @param term The term.
	 * @param token The token the term is written at, which positions and anchors the view.
	 * @returns The view.
	 */
	private _toTermView(term: Quad_Subject | Quad_Object, token: QuadContext['objectToken']): TermData {
		const value = term as NamedNode | BlankNode | Literal;
		const label = this._resolveLabel(value);
		const written = hasSourcePosition(token);

		return {
			term: value,
			label: label.text,
			prefixedName: this._toPrefixedName(value),
			anchor: written ? token.startOffset : undefined,
			editable: written
		};
	}

	/**
	 * Build the view of the object of a statement. An inline blank node is linked to its own
	 * entry, and a collection stands in for its items.
	 * @param quad The statement.
	 * @returns The view.
	 */
	private _toObjectTermView(quad: QuadContext): TermData {
		return this._decorateValue(this._toTermView(quad.object, quad.objectToken), quad.object, true);
	}

	/**
	 * Build the view of an item of a collection. The item is positioned by the token of its
	 * `rdf:first` statement, which the reader points at the item itself, so an item can be edited
	 * in place like any other value. A blank node item may still have a form of its own.
	 * @param item The item.
	 * @returns The view.
	 */
	private _toItemTermView(item: CollectionItem): TermData {
		return this._decorateValue(this._toTermView(item.term as Quad_Object, item.quad.objectToken), item.term, false);
	}

	/**
	 * Add to the view of a value what tells a resource apart from a literal: the glyph of an IRI,
	 * the items of a collection, or the nested form of a blank node.
	 * @param view The view of the value.
	 * @param term The value.
	 * @param inlineOnly Whether only a blank node written inline gets a nested form.
	 * @returns The decorated view.
	 */
	private _decorateValue(view: TermData, term: Term, inlineOnly: boolean): TermData {
		if (term.termType === 'NamedNode') {
			return term.value === RDF.nil ? { ...view, collection: { items: [] } } : this._withResourceMark(view, term.value);
		}

		if (term.termType !== 'BlankNode') {
			return view;
		}

		const items = this._index.collections.get(termToString(term));

		if (items) {
			return { ...view, collection: { items: items.map(item => this._toItemTermView(item)) } };
		}

		const nested = this._toNestedRef(term, inlineOnly);

		return nested ? { ...view, nested } : view;
	}

	/**
	 * Build the reference from a value to the blank node resource it denotes.
	 * @param term The blank node.
	 * @param inlineOnly Whether only a blank node written inline is referred to.
	 * @returns The reference, or `undefined` when the node has no form of its own.
	 */
	private _toNestedRef(term: BlankNode, inlineOnly: boolean): NestedResourceData | undefined {
		const nested = getEntry(this._index, term);

		if (!nested || (inlineOnly && !nested.nested)) {
			return undefined;
		}

		const typeIris = typeIrisOf(nested);

		return {
			term,
			propertyCount: _countProperties(nested),
			label: this._resolveLabel(nested.term).text || undefined,
			typeLabel: typeIris.length > 0 ? this._resolveLabel(RdfDataFactory.namedNode(typeIris[0])).text : undefined
		};
	}

	/**
	 * Mark an IRI value with the glyph of the resource it denotes. A resource the document
	 * describes is marked by its own statements, as in the resource list; any other IRI is marked
	 * by what the store knows about it. Nothing is inferred here: what a resource is, is for the
	 * reasoner to say.
	 * @param view The view of the value.
	 * @param iri The IRI.
	 * @returns The marked view.
	 */
	private _withResourceMark(view: TermData, iri: string): TermData {
		const entry = getEntry(this._index, RdfDataFactory.namedNode(iri));
		const stated = entry ? this._resolveIconName(entry, typeIrisOf(entry)) : undefined;
		const iconName = stated && stated !== DEFAULT_ICON ? stated : this._options.resolveObjectIcon?.(iri) ?? stated;

		return { ...view, iconName };
	}

	/**
	 * Resolve the display text of a term: what the definition tree calls it, so a card and the
	 * tree node of one resource carry the same name, falling back to the prefixed name or the
	 * local part of an IRI.
	 * @param term The term.
	 * @returns The text and its language.
	 */
	private _resolveLabel(term: NamedNode | BlankNode | Literal): ResolvedLabel {
		if (term.termType === 'Literal') {
			return { text: term.value, language: term.language || undefined };
		}

		if (term.termType === 'BlankNode') {
			// A blank node has no name of its own, but the label predicates include `sh:path`, so a
			// property shape is named by the path it constrains, exactly as in the definition tree.
			// The resolver falls back to the identifier when it finds nothing. That identifier is
			// assigned by the parser and means nothing to a reader, so it is treated as no label.
			const label = this._context.getResourceLabel(term.value);

			return { text: label?.value === term.value ? '' : (label?.value ?? ''), language: label?.language };
		}

		const label = this._context.getResourceLabel(term.value);

		if (label?.value) {
			return { text: label.value, language: label.language };
		}

		return { text: this._toPrefixedName(term) ?? Uri.getLocalPart(term.value) ?? term.value };
	}


	/**
	 * Resolve the types a resource asserts as pills, named as the labels of any other terms are and
	 * marked as values naming them are.
	 * @param typeIris The type IRIs.
	 * @returns The pills, or `undefined` when the resource asserts no type.
	 */
	private _resolveTypes(typeIris: readonly string[]): ResourcePillData[] | undefined {
		if (typeIris.length === 0) {
			return undefined;
		}

		return typeIris.map(iri => this._typePillOf(iri));
	}

	/**
	 * Resolve the types the store gives a resource besides those it asserts, which the reasoner
	 * inferred, as pills.
	 * @param entry The resource.
	 * @param typeIris The types the resource asserts.
	 * @returns The pills, or `undefined` when no other type is inferred.
	 */
	private _resolveInferredTypes(entry: ResourceIndexEntry, typeIris: readonly string[]): ResourcePillData[] | undefined {
		const asserted = new Set(typeIris);
		const inferred = (this._options.shownTypesOf?.(entry.term) ?? []).filter(iri => !asserted.has(iri));

		return this._resolveTypes(inferred);
	}

	/**
	 * The pill of a type, made once per builder.
	 * @param iri The IRI of the type.
	 * @returns The pill.
	 */
	private _typePillOf(iri: string): ResourcePillData {
		const known = this._typePills.get(iri);

		if (known) {
			return known;
		}

		const term = RdfDataFactory.namedNode(iri);
		const view = this._withResourceMark({ term, label: this._resolveLabel(term).text, prefixedName: this._toPrefixedName(term), editable: false }, iri);
		const pill: ResourcePillData = {
			subject: term,
			label: view.label ?? iri,
			hasLabel: Boolean(this._context.getResourceLabel(iri)?.value),
			prefixedName: view.prefixedName,
			iconName: view.iconName ?? DEFAULT_ICON
		};

		this._typePills.set(iri, pill);

		return pill;
	}

	/**
	 * Resolve the glyph that marks what kind of resource this is, from its types, its range and
	 * the statements that identify a shape declaring no type of its own.
	 * @param entry The resource.
	 * @param typeIris The types the resource asserts.
	 * @returns The icon name.
	 */
	private _resolveIconName(entry: ResourceIndexEntry, typeIris: readonly string[]): string {
		return getSubjectIconName(typeIris, getIconContextOf(entry.quads));
	}

	/**
	 * Render a term as a prefixed name when a prefix is declared for its namespace.
	 * @param term The term.
	 * @returns The prefixed name, or `undefined` for a blank node, a literal or an undeclared namespace.
	 */
	private _toPrefixedName(term: NamedNode | BlankNode | Literal): string | undefined {
		if (term.termType !== 'NamedNode') {
			return undefined;
		}

		const namespaceIri = Uri.getNamespaceIri(term.value);
		const prefix = this._context.getPrefixForNamespaceIri(namespaceIri);

		return prefix === undefined ? undefined : `${prefix}:${term.value.slice(namespaceIri.length)}`;
	}
}

/**
 * The position of the type a resource is shown by among the types it asserts: the first, passing
 * over `owl:NamedIndividual` when it asserts another, as an individual is better told by its class.
 * @param typeIris The types the resource asserts.
 * @returns The index, or `-1` when the resource asserts no type.
 */
function _primaryTypeIndex(typeIris: readonly string[]): number {
	const index = typeIris.findIndex(type => type !== OWL.NamedIndividual);

	return index >= 0 ? index : typeIris.length > 0 ? 0 : -1;
}

/**
 * Count the predicates of a resource, leaving out those that chain a collection.
 * @param entry The resource.
 * @returns The number of predicates.
 */
function _countProperties(entry: ResourceIndexEntry): number {
	return new Set(entry.quads.map(quad => quad.predicate.value).filter(iri => !isCollectionChainPredicate(iri))).size;
}

/**
 * Cut the values of a statement in the summary of a blank node to those a title bar has room for,
 * an ellipsis standing in for the rest.
 * @param values The labels of the values.
 * @returns The labels named.
 */
function _limitSummaryValues(values: readonly string[]): string[] {
	return values.length > MAX_SUMMARY_VALUES ? [...values.slice(0, MAX_SUMMARY_VALUES), SUMMARY_ELLIPSIS] : [...values];
}

/**
 * The local part of the IRI of a resource, which renaming it changes as F2 does: what follows the
 * prefix of its prefixed name, else what follows the namespace of the IRI.
 * @param term The resource.
 * @param prefixedName The prefixed name of the resource, if it has one.
 * @returns The local part, or `undefined` for a blank node and an IRI without one.
 */
function _localPartOf(term: NamedNode | BlankNode, prefixedName: string | undefined): string | undefined {
	if (term.termType !== 'NamedNode') {
		return undefined;
	}

	const localPart = prefixedName ? prefixedName.slice(prefixedName.indexOf(':') + 1) : term.value.slice(Uri.getNamespaceIri(term.value).length);

	return localPart || undefined;
}

/**
 * Where a resource is first written: the position of the subject of its first statement.
 * @param entry The resource.
 * @returns The position, or `undefined` for a resource written nowhere, as one only referred to.
 */
function _positionOf(entry: ResourceIndexEntry): DocumentPosition | undefined {
	const token = entry.quads[0]?.subjectToken;

	if (!token || !hasSourcePosition(token)) {
		return undefined;
	}

	const { start } = getTokenPosition(token);

	return { line: start.line, character: start.character };
}
