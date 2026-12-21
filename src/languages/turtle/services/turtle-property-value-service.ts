import * as vscode from 'vscode';
import { RDF } from '@faubulous/mentor-rdf';
import { IToken, RdfToken } from '@faubulous/mentor-rdf-parsers';
import { TermSerializer } from '@faubulous/mentor-rdf-serializers';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { PropertyValue } from '@src/services/validation/property-value';
import { getIriFromToken, getStatementEndIndex, getTokenIndexAtPosition } from '@src/utilities';
import { RdfDataFactory } from '@src/utilities/rdf';
import { getRangeFromToken } from '@src/utilities/vscode/tokens';

/**
 * The indentation of a property that is added to a statement whose properties are written on the
 * line of the subject.
 */
const PROPERTY_INDENTATION = '    ';

/**
 * The token types that open a nested part of a statement: a blank node property list, a
 * collection, an annotation, a triple term, a reified triple or a formula.
 */
const OPENING_TOKENS = new Set([RdfToken.LBRACKET.name, RdfToken.LPARENT.name, RdfToken.OPEN_ANNOTATION.name, RdfToken.OPEN_TRIPLE_TERM.name, RdfToken.OPEN_REIFIED_TRIPLE.name, RdfToken.LCURLY.name]);

/**
 * The token types that close a nested part of a statement.
 */
const CLOSING_TOKENS = new Set([RdfToken.RBRACKET.name, RdfToken.RPARENT.name, RdfToken.CLOSE_ANNOTATION.name, RdfToken.CLOSE_TRIPLE_TERM.name, RdfToken.CLOSE_REIFIED_TRIPLE.name, RdfToken.RCURLY.name]);

/**
 * A statement that describes a resource in a document, by the indexes of its tokens.
 */
interface SubjectStatement {
	/**
	 * The index of the subject token.
	 */
	readonly subjectIndex: number;

	/**
	 * The index of the last token of the statement: the `.` that ends it, or the last object.
	 */
	readonly endIndex: number;
}

/**
 * The objects of one property in a statement, by the indexes of their tokens.
 */
interface ObjectList {
	/**
	 * The IRI of the property.
	 */
	readonly predicate: string;

	/**
	 * The index of the first token of the first object.
	 */
	readonly startIndex: number;

	/**
	 * The index of the last token of the last object.
	 */
	readonly endIndex: number;
}

/**
 * Writes values of the properties of a resource into a Turtle or TriG document: a property the
 * resource has gets the value in place of its objects, any other property is added to the end of
 * the statement that describes the resource.
 */
export class TurtlePropertyValueService {
	/**
	 * Create the edit that gives a resource values of properties: each replaces the objects of its
	 * property where the document states it, and the properties the document does not state are
	 * added to the first statement about the resource, one per line, in the order given.
	 * @param document The text document.
	 * @param context The context of the document.
	 * @param subject The IRI of the resource.
	 * @param values The values, at most one per property.
	 * @returns The edit, or `undefined` when the document does not describe the resource.
	 */
	createSetValuesEdit(document: vscode.TextDocument, context: TurtleDocument, subject: string, values: readonly PropertyValue[]): vscode.WorkspaceEdit | undefined {
		const statements = this._getStatements(context, subject);

		if (statements.length === 0) {
			return undefined;
		}

		const serializer = TermSerializer.forSyntax(context.syntax, { prefixes: context.namespaces });
		const objectLists = statements.flatMap(statement => this._getObjectLists(context, statement));
		const edit = new vscode.WorkspaceEdit();
		const addedProperties: string[] = [];

		for (const { predicate, value } of values) {
			const objectText = serializer.serializeObject(value);
			const stated = objectLists.filter(list => list.predicate === predicate);

			for (const list of stated) {
				edit.replace(document.uri, this._getRange(context, list.startIndex, list.endIndex), objectText);
			}

			if (stated.length === 0) {
				addedProperties.push(`${serializer.serializePredicate(RdfDataFactory.namedNode(predicate))} ${objectText}`);
			}
		}

		if (addedProperties.length > 0) {
			this._addProperties(document, context, statements[0], addedProperties, edit);
		}

		return edit;
	}

	/**
	 * Get the statements that describe a resource, in the order of the document.
	 * @param context The context of the document.
	 * @param subject The IRI of the resource.
	 * @returns The statements whose subject is the resource.
	 */
	private _getStatements(context: TurtleDocument, subject: string): SubjectStatement[] {
		const statements: SubjectStatement[] = [];

		for (const range of context.subjects.getRanges(subject)) {
			const subjectIndex = getTokenIndexAtPosition(context.tokens, range.start);

			if (subjectIndex >= 0) {
				statements.push({ subjectIndex, endIndex: getStatementEndIndex(context.tokens, subjectIndex) });
			}
		}

		return statements;
	}

	/**
	 * Get the object lists of the properties of a statement; those of nested blank nodes,
	 * collections and annotations are skipped.
	 * @param context The context of the document.
	 * @param statement The statement.
	 * @returns The object lists, in the order of the statement.
	 */
	private _getObjectLists(context: TurtleDocument, statement: SubjectStatement): ObjectList[] {
		const tokens = context.tokens;
		const lastIndex = this._getLastContentIndex(tokens, statement);
		const lists: ObjectList[] = [];
		let index = statement.subjectIndex + 1;

		while (index <= lastIndex) {
			if (tokens[index].tokenType.name === RdfToken.SEMICOLON.name) {
				index++;
				continue;
			}

			const predicate = this._getPredicateIri(context, tokens[index]);
			const endIndex = this._getObjectListEndIndex(tokens, index + 1, lastIndex);

			if (predicate && endIndex > index) {
				lists.push({ predicate, startIndex: index + 1, endIndex });
			}

			index = endIndex + 1;
		}

		return lists;
	}

	/**
	 * Get the index of the last token of a statement before the `.` that ends it.
	 * @param tokens The tokens of the document.
	 * @param statement The statement.
	 * @returns The index.
	 */
	private _getLastContentIndex(tokens: IToken[], statement: SubjectStatement): number {
		return tokens[statement.endIndex].tokenType.name === RdfToken.PERIOD.name ? statement.endIndex - 1 : statement.endIndex;
	}

	/**
	 * Get the IRI of a predicate token: `a` stands for `rdf:type`.
	 * @param context The context of the document.
	 * @param token The token.
	 * @returns The IRI, or `undefined` for a token that is no IRI.
	 */
	private _getPredicateIri(context: TurtleDocument, token: IToken): string | undefined {
		if (token.tokenType.name === RdfToken.A.name) {
			return RDF.type;
		}

		return getIriFromToken(context.namespaces, token);
	}

	/**
	 * Get the index of the last token of the objects of a property: the token before the `;` that
	 * ends them at the level of the statement, or the last token of the statement.
	 * @param tokens The tokens of the document.
	 * @param startIndex The index of the first token after the predicate.
	 * @param lastIndex The index of the last token of the statement before its `.`.
	 * @returns The index.
	 */
	private _getObjectListEndIndex(tokens: IToken[], startIndex: number, lastIndex: number): number {
		let depth = 0;

		for (let index = startIndex; index <= lastIndex; index++) {
			const type = tokens[index].tokenType.name;

			if (OPENING_TOKENS.has(type)) {
				depth++;
			} else if (CLOSING_TOKENS.has(type)) {
				depth--;
			} else if (type === RdfToken.SEMICOLON.name && depth === 0) {
				return index - 1;
			}
		}

		return lastIndex;
	}

	/**
	 * Add properties to the end of a statement, each on a line of its own at the indentation of
	 * the last property of the statement, or one level below the subject when the properties
	 * are written on the line of the subject.
	 * @param document The text document.
	 * @param context The context of the document.
	 * @param statement The statement.
	 * @param properties The text of each property with its object.
	 * @param edit The edit to add to.
	 */
	private _addProperties(document: vscode.TextDocument, context: TurtleDocument, statement: SubjectStatement, properties: readonly string[], edit: vscode.WorkspaceEdit): void {
		const tokens = context.tokens;
		const lastToken = tokens[this._getLastContentIndex(tokens, statement)];
		const indentation = this._getPropertyIndentation(document, context, statement);
		const lines = properties.map(property => `\n${indentation}${property}`);
		const text = lastToken.tokenType.name === RdfToken.SEMICOLON.name ? lines.map(line => `${line} ;`).join('') : ` ;${lines.join(' ;')}`;

		edit.insert(document.uri, getRangeFromToken(lastToken).end, text);
	}

	/**
	 * Get the indentation of the properties of a statement: that of the line of its last property
	 * when it is not the line of the subject, otherwise one level below the subject.
	 * @param document The text document.
	 * @param context The context of the document.
	 * @param statement The statement.
	 * @returns The indentation.
	 */
	private _getPropertyIndentation(document: vscode.TextDocument, context: TurtleDocument, statement: SubjectStatement): string {
		const tokens = context.tokens;
		const subjectLine = getRangeFromToken(tokens[statement.subjectIndex]).start.line;
		const lists = this._getObjectLists(context, statement);
		const lastPredicateIndex = lists.length > 0 ? lists[lists.length - 1].startIndex - 1 : statement.subjectIndex;
		const predicateLine = getRangeFromToken(tokens[lastPredicateIndex]).start.line;
		const getIndentation = (line: number) => document.lineAt(line).text.match(/^\s*/)?.[0] ?? '';

		return predicateLine !== subjectLine ? getIndentation(predicateLine) : getIndentation(subjectLine) + PROPERTY_INDENTATION;
	}

	/**
	 * Get the range of the tokens from one index to another.
	 * @param context The context of the document.
	 * @param startIndex The index of the first token.
	 * @param endIndex The index of the last token.
	 * @returns The range.
	 */
	private _getRange(context: TurtleDocument, startIndex: number, endIndex: number): vscode.Range {
		return new vscode.Range(getRangeFromToken(context.tokens[startIndex]).start, getRangeFromToken(context.tokens[endIndex]).end);
	}
}
