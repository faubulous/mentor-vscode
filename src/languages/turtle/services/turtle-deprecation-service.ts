import * as vscode from 'vscode';
import { OWL } from '@faubulous/mentor-rdf';
import { RdfToken } from '@faubulous/mentor-rdf-parsers';
import { findPrefix } from '@faubulous/mentor-rdf-serializers';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { PrefixDefinition, TurtlePrefixDefinitionService } from '@src/languages/turtle/services/turtle-prefix-definition-service';
import { PrefixLookupService } from '@src/services/document/prefix-lookup-service';
import { getStatementEndIndex, getTokenIndexAtPosition } from '@src/utilities';
import { appendWorkspaceEdit } from '@src/utilities/vscode/edit';
import { getRangeFromToken } from '@src/utilities/vscode/tokens';

/**
 * The namespace of the DCMI Metadata Terms, which `dcterms:isReplacedBy` belongs to.
 */
const DCTERMS_NAMESPACE = 'http://purl.org/dc/terms/';

/**
 * The IRI of `dcterms:isReplacedBy`.
 */
const DCTERMS_IS_REPLACED_BY = `${DCTERMS_NAMESPACE}isReplacedBy`;

/**
 * The prefixes the deprecation statement is written with when the document declares none for
 * their namespaces, by namespace.
 */
const STANDARD_PREFIXES: Readonly<Record<string, string>> = {
	'http://www.w3.org/2002/07/owl#': 'owl',
	[DCTERMS_NAMESPACE]: 'dcterms'
};

/**
 * Writes the statement that deprecates a resource in favour of another one into a Turtle or TriG
 * document: `‹iri› owl:deprecated true ; dcterms:isReplacedBy ‹replacement› .`
 */
export class TurtleDeprecationService {
	constructor(
		private readonly _prefixDefinitionService: TurtlePrefixDefinitionService,
		private readonly _prefixLookupService: PrefixLookupService
	) { }

	/**
	 * Create the edit that deprecates a resource: the deprecation statement after the statement
	 * that describes the resource, at its indentation, and the declarations of the prefixes it is
	 * written with. A prefix is declared only when its usual name is free and resolves to its
	 * namespace; otherwise the statement writes the full IRI.
	 * @param document The text document.
	 * @param context The context of the document.
	 * @param iri The IRI of the deprecated resource.
	 * @param replacement The IRI of the resource that replaces it.
	 * @returns The edit, or `undefined` when the document does not describe the resource.
	 */
	async createDeprecationEdit(document: vscode.TextDocument, context: TurtleDocument, iri: string, replacement: string): Promise<vscode.WorkspaceEdit | undefined> {
		const subjectRange = context.subjects.first(iri);
		const subjectIndex = subjectRange ? getTokenIndexAtPosition(context.tokens, subjectRange.start) : -1;

		if (!subjectRange || subjectIndex < 0) {
			return undefined;
		}

		const missingPrefixes: PrefixDefinition[] = [];
		const write = (term: string) => this._getTermText(context, term, missingPrefixes);
		const statement = `${write(iri)} ${write(OWL.deprecated)} true ; ${write(DCTERMS_IS_REPLACED_BY)} ${write(replacement)} .`;

		const endToken = context.tokens[getStatementEndIndex(context.tokens, subjectIndex)];
		const separator = endToken.tokenType.name === RdfToken.PERIOD.name ? '' : ' .';
		const indentation = document.lineAt(subjectRange.start.line).text.match(/^\s*/)?.[0] ?? '';
		const edit = new vscode.WorkspaceEdit();

		edit.insert(document.uri, getRangeFromToken(endToken).end, `${separator}\n\n${indentation}${statement}`);

		if (missingPrefixes.length > 0) {
			appendWorkspaceEdit(edit, await this._prefixDefinitionService.implementPrefixes(document, missingPrefixes));
		}

		return edit;
	}

	/**
	 * Get how an IRI is written in the document: as a prefixed name with a declared prefix, with
	 * the usual prefix of its namespace when that can be declared, or in full.
	 * @param context The context of the document.
	 * @param iri The IRI.
	 * @param missingPrefixes The prefixes to declare, to add to.
	 * @returns The text of the IRI.
	 */
	private _getTermText(context: TurtleDocument, iri: string, missingPrefixes: PrefixDefinition[]): string {
		const declared = findPrefix(iri, context.namespaces);

		if (declared) {
			return `${declared.prefix}:${declared.localName}`;
		}

		const namespace = Object.keys(STANDARD_PREFIXES).find(candidate => iri.startsWith(candidate));
		const prefix = namespace !== undefined ? STANDARD_PREFIXES[namespace] : undefined;

		if (namespace === undefined || prefix === undefined || !this._canDeclare(context, prefix, namespace)) {
			return `<${iri}>`;
		}

		if (!missingPrefixes.some(definition => definition.prefix === prefix)) {
			missingPrefixes.push({ prefix, namespaceIri: undefined });
		}

		return `${prefix}:${iri.substring(namespace.length)}`;
	}

	/**
	 * Indicate whether a prefix can be declared for a namespace: the document does not declare it
	 * yet, and looking it up gives the namespace.
	 * @param context The context of the document.
	 * @param prefix The prefix.
	 * @param namespace The namespace IRI.
	 * @returns `true` when the prefix can be declared.
	 */
	private _canDeclare(context: TurtleDocument, prefix: string, namespace: string): boolean {
		return context.namespaces[prefix] === undefined
			&& this._prefixLookupService.getUriForPrefix(context.uri.toString(), prefix) === namespace;
	}
}
