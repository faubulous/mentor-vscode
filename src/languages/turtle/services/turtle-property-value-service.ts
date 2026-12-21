import * as vscode from 'vscode';
import { RdfToken } from '@faubulous/mentor-rdf-parsers';
import { TermSerializer } from '@faubulous/mentor-rdf-serializers';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { PropertyValue } from '@src/services/validation/property-value';
import { getObjectLists, getStatementContentEndIndex, getTokenIndexAtPosition } from '@src/utilities';
import { RdfDataFactory } from '@src/utilities/rdf';
import { getRangeFromToken } from '@src/utilities/vscode/tokens';

/**
 * The indentation of a property that is added to a statement whose properties are written on the
 * line of the subject.
 */
const PROPERTY_INDENTATION = '    ';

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
		const subjectIndexes = this._getSubjectIndexes(context, subject);

		if (subjectIndexes.length === 0) {
			return undefined;
		}

		const serializer = TermSerializer.forSyntax(context.syntax, { prefixes: context.namespaces });
		const objectLists = subjectIndexes.flatMap(subjectIndex => getObjectLists(context.tokens, context.namespaces, subjectIndex));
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
			this._addProperties(document, context, subjectIndexes[0], addedProperties, edit);
		}

		return edit;
	}

	/**
	 * Get the indexes of the subject tokens of the statements that describe a resource, in the
	 * order of the document.
	 * @param context The context of the document.
	 * @param subject The IRI of the resource.
	 * @returns The indexes.
	 */
	private _getSubjectIndexes(context: TurtleDocument, subject: string): number[] {
		return context.subjects.getRanges(subject)
			.map(range => getTokenIndexAtPosition(context.tokens, range.start))
			.filter(subjectIndex => subjectIndex >= 0);
	}

	/**
	 * Add properties to the end of a statement, each on a line of its own at the indentation of
	 * the last property of the statement, or one level below the subject when the properties
	 * are written on the line of the subject.
	 * @param document The text document.
	 * @param context The context of the document.
	 * @param subjectIndex The index of the subject token of the statement.
	 * @param properties The text of each property with its object.
	 * @param edit The edit to add to.
	 */
	private _addProperties(document: vscode.TextDocument, context: TurtleDocument, subjectIndex: number, properties: readonly string[], edit: vscode.WorkspaceEdit): void {
		const lastToken = context.tokens[getStatementContentEndIndex(context.tokens, subjectIndex)];
		const indentation = this._getPropertyIndentation(document, context, subjectIndex);
		const lines = properties.map(property => `\n${indentation}${property}`);
		const text = lastToken.tokenType.name === RdfToken.SEMICOLON.name ? lines.map(line => `${line} ;`).join('') : ` ;${lines.join(' ;')}`;

		edit.insert(document.uri, getRangeFromToken(lastToken).end, text);
	}

	/**
	 * Get the indentation of the properties of a statement: that of the line of its last property
	 * when it is not the line of the subject, otherwise one level below the subject.
	 * @param document The text document.
	 * @param context The context of the document.
	 * @param subjectIndex The index of the subject token of the statement.
	 * @returns The indentation.
	 */
	private _getPropertyIndentation(document: vscode.TextDocument, context: TurtleDocument, subjectIndex: number): string {
		const tokens = context.tokens;
		const subjectLine = getRangeFromToken(tokens[subjectIndex]).start.line;
		const lists = getObjectLists(tokens, context.namespaces, subjectIndex);
		const lastPredicateIndex = lists.length > 0 ? lists[lists.length - 1].startIndex - 1 : subjectIndex;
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
