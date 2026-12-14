import { ManchesterCompletion, ManchesterProblem, ReadClassExpression } from '@faubulous/mentor-rdf-parsers';
import { ManchesterExpressionData, ManchesterTokenData } from '@src/services/resource/resource-card-data';
import { ManchesterClassExpressionSerializer, StatementLookup } from '@faubulous/mentor-rdf-serializers';
import { BlankNode, NamedNode, Quad, Term } from '@rdfjs/types';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { ResourceIndex, getEntry } from '@src/services/resource/resource-index';
import { ManchesterSyntaxService } from '@src/services/vocabulary/manchester-syntax-service';
import { ClassExpressionKind } from '@src/services/vocabulary/predicate-range';
import { hasSourcePosition } from '@src/utilities/tokens';
import { ObjectListQuads } from './object-list-quads';
import { StatementValue } from './statement-value';

/**
 * What a text typed in the Manchester syntax reads as: the values of the statement where it reads
 * without problems, its tokens, its problems and what may be written at the caret.
 */
export interface ClassExpressionTextRead {
	/**
	 * The values, in order, where the text reads without problems.
	 */
	values?: StatementValue[];

	/**
	 * The text of each value and its tokens, in the order of the values, where the text reads
	 * without problems.
	 */
	expressions?: ManchesterExpressionData[];

	/**
	 * The tokens of the text, as they are highlighted.
	 */
	tokens: ManchesterTokenData[];

	/**
	 * The problems of the text.
	 */
	problems: ManchesterProblem[];

	/**
	 * What may be written at the caret.
	 */
	completion?: ManchesterCompletion;
}

/**
 * A value written under a predicate, with the form an expression of it is compared by.
 */
interface WrittenExpression {
	anchor: number;
	form: string;
}

/**
 * Reads the text of a class expression or data range of a row, typed in the Manchester syntax, into
 * the values of its statement. An expression that is the same as the value the text edits refers
 * to it, so it keeps how it is written; the others are new values, their blank nodes written
 * inline. Expressions are the same where they are written alike in the Manchester
 * syntax, by IRIs, which tells the same expression whatever its blank nodes are named and whether
 * its nodes state their types.
 */
export class ClassExpressionTextReader {
	/**
	 * Writes expressions by the IRIs of their entities, the form they are compared by.
	 */
	private readonly _comparisonSerializer = new ManchesterClassExpressionSerializer();

	/**
	 * Create the reader for a document.
	 * @param _manchester Reads and writes the Manchester syntax.
	 * @param _context The document.
	 * @param _index The resources of the document, which hold the values written.
	 */
	constructor(
		private readonly _manchester: ManchesterSyntaxService,
		private readonly _context: IDocumentContext,
		private readonly _index: ResourceIndex | undefined
	) { }

	/**
	 * Read the text of the values of a row, separated by commas.
	 * @param text The text.
	 * @param subject The resource of the row.
	 * @param predicate The IRI of the predicate of the row.
	 * @param kind Whether the row holds class expressions or data ranges; none for a row of
	 * resources that takes no expressions, whose text names resources of any kind.
	 * @param caret The offset of the caret, where completions are asked for.
	 * @param anchors The anchors of the written values the text edits, which a value the same as
	 * one of them refers to; none for new values only.
	 * @param bound The IRI each name the text was shown or inserted with stands for, by name.
	 * @returns What the text reads as.
	 */
	read(text: string, subject: NamedNode | BlankNode, predicate: string, kind: ClassExpressionKind | undefined, caret?: number, anchors: readonly number[] = [], bound: Readonly<Record<string, string>> = {}): ClassExpressionTextRead {
		const result = this._manchester.read(text, kind, this._context, caret, bound);
		const problems = kind ? result.problems : [...result.problems, ..._expressionProblemsOf(result.expressions)];
		const read = { tokens: result.tokens, problems, completion: result.completion };

		if (problems.length > 0) {
			return read;
		}

		const comparedKind = kind ?? 'class';
		const written = anchors.length > 0 ? this._writtenExpressionsOf(subject, predicate, comparedKind).filter(candidate => anchors.includes(candidate.anchor)) : [];
		const quads = new ObjectListQuads(result.quads);
		const lookup = _lookupOf(result.quads);
		const values = result.expressions.map(expression => {
			const form = this._formOf(expression.term, lookup, comparedKind);
			const index = form !== undefined ? written.findIndex(candidate => candidate.form === form) : -1;

			if (index < 0) {
				return quads.valueOf(expression.term);
			}

			const [match] = written.splice(index, 1);

			return { kind: 'existing', anchor: match.anchor } as StatementValue;
		});

		const expressions = result.expressions.map(expression => _expressionAt(text, read.tokens, expression.range));

		return { ...read, values, expressions };
	}

	/**
	 * The expressions written under a predicate of a resource, each with the form it is compared by.
	 * @param subject The resource.
	 * @param predicate The IRI of the predicate.
	 * @param kind Whether they are class expressions or data ranges.
	 * @returns The expressions, in document order.
	 */
	private _writtenExpressionsOf(subject: NamedNode | BlankNode, predicate: string, kind: ClassExpressionKind): WrittenExpression[] {
		const entry = this._index ? getEntry(this._index, subject) : undefined;
		const lookup: StatementLookup = node => (this._index ? getEntry(this._index, node)?.quads : undefined) ?? [];
		const written: WrittenExpression[] = [];

		for (const quad of entry?.quads ?? []) {
			const form = quad.predicate.value === predicate && hasSourcePosition(quad.objectToken) ? this._formOf(quad.object, lookup, kind) : undefined;

			if (form !== undefined) {
				written.push({ anchor: quad.objectToken.startOffset, form });
			}
		}

		return written;
	}

	/**
	 * The form an expression is compared by: written by the IRIs of its entities.
	 * @param term The term of the expression.
	 * @param lookup Looks up the statements about its blank nodes.
	 * @param kind Whether it is a class expression or a data range.
	 * @returns The form, or `undefined` where it is no well-formed expression.
	 */
	private _formOf(term: Term, lookup: StatementLookup, kind: ClassExpressionKind): string | undefined {
		return term.termType === 'NamedNode' || term.termType === 'BlankNode'
			? this._comparisonSerializer.serialize(term, lookup, kind)?.text
			: undefined;
	}
}

/**
 * The problems of the expressions of a text of names only: each value that is no name.
 * @param expressions The expressions read.
 * @returns The problems.
 */
function _expressionProblemsOf(expressions: readonly ReadClassExpression[]): ManchesterProblem[] {
	return expressions
		.filter(expression => expression.term.termType !== 'NamedNode')
		.map(expression => ({ range: expression.range, message: 'This property takes resources, not class expressions' }));
}

/**
 * Look up the statements about blank nodes in a list of quads.
 * @param quads The quads.
 * @returns The lookup.
 */
function _lookupOf(quads: readonly Quad[]): StatementLookup {
	const bySubject = new Map<string, Quad[]>();

	for (const quad of quads) {
		bySubject.set(quad.subject.value, [...(bySubject.get(quad.subject.value) ?? []), quad]);
	}

	return node => bySubject.get(node.value) ?? [];
}

/**
 * The text of an expression of a text and its tokens, where the expression stands alone.
 * @param text The text.
 * @param tokens The tokens of the text.
 * @param range Where the expression stands in the text.
 * @returns The text of the expression and its tokens.
 */
function _expressionAt(text: string, tokens: readonly ManchesterTokenData[], range: { start: number; end: number }): ManchesterExpressionData {
	const inside = tokens.filter(token => range.start <= token.range.start && token.range.end <= range.end);

	return {
		text: text.slice(range.start, range.end),
		tokens: inside.map(token => ({ ...token, range: { start: token.range.start - range.start, end: token.range.end - range.start } }))
	};
}
