import * as vscode from 'vscode';
import { Quad, Quad_Graph, Quad_Subject } from "@rdfjs/types";
import { Store, VocabularyRepository, _OWL, _RDF, _RDFS, _SH, _SKOS, _SKOS_XL, SH } from '@faubulous/mentor-rdf';
import { Uri, NamedNode, BlankNode, Literal } from '@faubulous/mentor-rdf';
import { LanguageTagUsageStats } from '@faubulous/mentor-rdf';
import { IToken } from '@faubulous/mentor-rdf-parsers';
import { ISettingsService } from '@src/services/core';
import { WorkspaceUri } from '@src/providers/workspace-uri';
import { TreeLabelStyle } from '@src/services/core/settings-service';
import { getPredicatesConfig } from '@src/utilities/vscode/config';
import { IDocumentContext, ITokenizedDocumentContext } from './document-context.interface';
import { DocumentGraphChange } from './document-graph-change';
import { DocumentLoadedStatements } from './document-loaded-statements';
import { RangeIndex } from '@src/utilities/range-index';
import { isGraphChanged, replaceGraphQuads } from '@src/utilities/rdf';

/**
 * The most statements a load may add and delete for the change to be kept on the context: an edit
 * changes a few, and a larger change is cheaper to read again from the graph than to keep.
 */
const MAX_KEPT_GRAPH_CHANGE = 1000;

/**
 * A literal value with optional language tag.
 */
export interface Label {
	/**
	 * The value of the literal.
	 */
	value: string;

	/**
	 * The language tag of the literal, if any.
	 */
	language: string | undefined;
}

/**
 * A class that provides access to RDF document specific data such as namespaces, graphs and token maps.
 */
export abstract class DocumentContext implements IDocumentContext {

	readonly uri: vscode.Uri;

	readonly graphs: string[] = [];

	slug: string | undefined;

	get graphIri(): vscode.Uri {
		return WorkspaceUri.toWorkspaceUri(this.uri, this.slug) || this.uri;
	}

	graphChange: DocumentGraphChange | undefined;

	/**
	 * The statements of the last load, kept for a document open in an editor until taken.
	 */
	private _loadedStatements: DocumentLoadedStatements | undefined;

	baseIri: string | undefined;

	namespaces: { [key: string]: string } = {};

	namespaceDefinitions = new RangeIndex();

	subjects = new RangeIndex();

	references = new RangeIndex();

	// TODO: Remove all type definitions from this map and query the combination of typeAssertion and typeDefinitions instead.
	typeAssertions = new RangeIndex();

	typeDefinitions = new RangeIndex();

	private _languageTagStats: LanguageTagUsageStats = {};

	get languageTagStats(): LanguageTagUsageStats {
		return this._languageTagStats;
	}

	set languageTagStats(stats: LanguageTagUsageStats) {
		this._languageTagStats = stats;

		// The primary language is derived from the statistics; derive it again on the next read.
		this._primaryLanguage = null;
	}

	private _primaryLanguage: string | undefined | null = null;

	get primaryLanguage(): string | undefined {
		if (this._primaryLanguage === null) {
			let maxFrequency = -1;

			this._primaryLanguage = undefined;

			for (let [lang, frequency] of Object.entries(this._languageTagStats)) {
				if (lang && frequency > maxFrequency) {
					maxFrequency = frequency;

					this._primaryLanguage = lang;
				}
			}
		}

		return this._primaryLanguage ?? undefined;
	}

	private _activeLanguageTag: string | undefined;

	get activeLanguageTag(): string | undefined {
		return this._activeLanguageTag;
	}

	set activeLanguageTag(value: string | undefined) {
		this._activeLanguageTag = value;

		if (value) {
			this._activeLanguage = value.split('-')[0];
		} else {
			this._activeLanguage = undefined;
		}
	}

	private _activeLanguage: string | undefined;


	get activeLanguage(): string | undefined {
		return this._activeLanguage;
	}

	/**
	 * The label and description predicates from the `mentor.predicates.*` settings.
	 * Backed by a cache that invalidates on configuration changes, so setting
	 * changes apply immediately (e.g. to hover tooltips) without a configuration
	 * read per access — this getter runs per tree node during a tree refresh.
	 */
	get predicates(): { label: string[]; description: string[] } {
		return getPredicatesConfig();
	}

	constructor(
		documentUri: vscode.Uri,
		protected readonly _store: Store,
		protected readonly _vocabulary: VocabularyRepository,
		protected readonly _settings: ISettingsService
	) {
		this.uri = documentUri;
	}

	abstract get isLoaded(): boolean;

	abstract get isParsed(): boolean;

	abstract isTokenized(): this is ITokenizedDocumentContext;

	get isTemporary(): boolean {
		return this.uri.scheme == 'git' || this.uri.scheme == 'untitled';
	}

	get isPreset(): boolean {
		return false;
	}

	abstract parse(text: string): IToken[];

	abstract loadTriples(data: string): Promise<void>;

	/**
	 * Updates the graph of the document to the given quads, changing only the statements that
	 * differ. Keeps the change in {@link graphChange} when it is small, and the statements for
	 * {@link takeLoadedStatements} when the document is open in an editor, where a check of the
	 * document follows the load.
	 * @param graph The graph of the document.
	 * @param quads The quads the graph should contain, in that graph.
	 * @returns `true` if the graph was changed, otherwise `false`.
	 */
	protected _replaceGraphQuads(graph: Quad_Graph, quads: Quad[]): boolean {
		const fromVersion = this._store.getGraphVersion(graph.value);
		const change = replaceGraphQuads(this._store, graph, quads);
		const isKept = change.added.length + change.deleted.length <= MAX_KEPT_GRAPH_CHANGE;

		const toVersion = this._store.getGraphVersion(graph.value);

		this.graphChange = isKept ? { graphUri: graph.value, fromVersion, toVersion, ...change } : undefined;
		this._loadedStatements = this._isOpenInEditor() ? { graphUri: graph.value, version: toVersion, quads } : undefined;

		return isGraphChanged(change);
	}

	/**
	 * Forgets the change and the statements of the last load, so that a load that fails leaves
	 * nothing behind that could be taken for its own.
	 */
	protected _forgetLastLoad(): void {
		this.graphChange = undefined;
		this._loadedStatements = undefined;
	}

	takeLoadedStatements(): DocumentLoadedStatements | undefined {
		const statements = this._loadedStatements;

		this._loadedStatements = undefined;

		return statements;
	}

	/**
	 * Indicates whether the document is open in an editor. Documents read by the workspace index
	 * are not, and keep no statements after a load.
	 */
	private _isOpenInEditor(): boolean {
		const uri = this.uri.toString();

		return vscode.workspace.textDocuments.some(document => document.uri.toString() === uri);
	}

	abstract infer(): Promise<void>;

	abstract getIriAtPosition(position: vscode.Position): string | undefined;

	abstract getLiteralAtPosition(position: vscode.Position): string | undefined;

	async onDidChangeDocument(e: vscode.TextDocumentChangeEvent): Promise<void> { };

	getTextDocument(): vscode.TextDocument | undefined {
		return vscode.workspace.textDocuments.find(d => d.uri.toString() === this.uri.toString());
	}

	getPrefixForNamespaceIri(namespaceIri: string): string | undefined {
		for (let [prefix, iri] of Object.entries(this.namespaces)) {
			if (iri === namespaceIri) {
				return prefix;
			}
		}
	}

	updateNamespacePrefix(oldPrefix: string, newPrefix: string) {
		const uri = this.namespaces[oldPrefix];

		if (!uri) return;

		delete this.namespaces[oldPrefix];

		this.namespaces[newPrefix] = uri;
	}

	getResourceLabel(subjectUri: string): Label {
		// TODO: Fix #10 in mentor-rdf; Refactor node identifiers to be node instances instead of strings.
		const subject = subjectUri.includes(':') ? new NamedNode(subjectUri) : new BlankNode(subjectUri);
		const treeLabelStyle = this._settings.get<TreeLabelStyle>('view.definitionTree.labelStyle', TreeLabelStyle.AnnotatedLabels);

		switch (treeLabelStyle) {
			case TreeLabelStyle.AnnotatedLabels: {
				const predicates = this.predicates.label.map(p => new NamedNode(p));

				// First, try to find a description in the current graph.
				let result = this._getResourceAnnotationFromPredicates(this.graphs, subject, predicates);

				if (result) {
					return result;
				}

				// If none is found, try to find a description in the default graph.
				result = this._getResourceAnnotationFromPredicates(undefined, subject, predicates);

				if (result) {
					return result;
				}

				// Fallback to URI labels without prefixes.
				break;
			}
			case TreeLabelStyle.UriLabelsWithPrefix: {
				const namespace = Uri.getNamespaceIri(subjectUri);
				let prefix = "?";

				for (let [p] of Object.entries(this.namespaces).filter(([_, ns]) => ns == namespace)) {
					prefix = p;
					break;
				}

				return {
					value: `${prefix}:${Uri.getLocalPart(subjectUri) || subjectUri}`,
					language: undefined
				};
			}
		}

		return {
			value: decodeURIComponent(Uri.getLocalPart(subjectUri) || subjectUri),
			language: undefined
		};
	}

	/**
	 * Get an annotation to a resource from a list of predicates. Either in the active document language or in the primary language.
	 * @param graphUris URIs of the graphs to query.
	 * @param subject A subject node.
	 * @param predicates A list of predicates to reqtrieve the label from.
	 * @returns The label of the resource as a string literal.
	 */
	private _getResourceAnnotationFromPredicates(graphUris: string[] | string | undefined, subject: NamedNode | BlankNode, predicates: NamedNode[]): Label | undefined {
		let languageLabel: Literal | undefined = undefined;
		let primaryLabel: Literal | undefined = undefined;
		let fallbackLabel: Literal | undefined = undefined;

		for (let p of predicates) {
			for (let q of this._store.matchAll(graphUris, subject, p, null, false)) {
				if (q.object.termType === 'Literal') {
					const literal = q.object as Literal;

					// Prefer to return non-empty values.
					if (literal.value.length == 0) {
						continue;
					}

					// Check if the literal language matches the active language
					if (literal.language === this.activeLanguageTag) {
						return literal;
					}

					// Store the literal if it matches the active language without the regional part.
					if (this.activeLanguage && literal.language.startsWith(this.activeLanguage)) {
						languageLabel = literal;
					}

					// Store the literal if it matches the primary language
					if (this.primaryLanguage === literal.language) {
						primaryLabel = literal;
					}

					// Store the first literal as a fallback value.
					if (!fallbackLabel) {
						fallbackLabel = literal;
					}
				} else if (p.value === SH.path) {
					return {
						value: this.getPropertyPathLabel(q.object as Quad_Subject),
						language: undefined
					};
				} else {
					return {
						value: Uri.getLocalPart(q.object.value) || '',
						language: undefined
					};
				}
			}

			// If we have found a label given the current predicates, we can stop 
			// searching as the predicates are ordered in priority.
			if (languageLabel || primaryLabel || fallbackLabel) {
				break;
			}
		}

		if (languageLabel) return languageLabel;
		if (primaryLabel) return primaryLabel;

		return fallbackLabel;
	}

	getPropertyPathLabel(node: Quad_Subject): string {
		let result = [];
		for (let c of this._vocabulary.getPropertyPathTokens(this.graphs, node)) {
			if (typeof (c) === 'string') {
				if (c === '|' || c === '/') {
					result.push(` ${c} `);
				} else {
					result.push(c);
				}
			} else {
				result.push(this.getResourceLabel(c.value).value);
			}
		}

		return result.join('');
	}

	getResourceDescription(subjectUri: string): Label | undefined {
		// TODO: Fix #10 in mentor-rdf; This is a hack: we need to return nodes from the Mentor RDF API instead of strings.
		const subject = subjectUri.includes(':') ? new NamedNode(subjectUri) : new BlankNode(subjectUri);
		const predicates = this.predicates.description.map(p => new NamedNode(p));

		// First, try to find a description in the current graph.
		let result = this._getResourceAnnotationFromPredicates(this.graphs, subject, predicates);

		if (result) {
			return result;
		}

		return this._getResourceAnnotationFromPredicates(undefined, subject, predicates);
	}

	getResourceIri(subjectIri: string): string {
		// TODO: Add support for virtual file systems provided by vscode such as vscode-vfs.
		if (subjectIri.startsWith('file')) {
			const u = vscode.Uri.parse(subjectIri);

			// Resolve relative file IRIs with regards to the directory of the current document.
			if (u.authority === '..') {
				// For a file URI the namespace is the directory of the current document.
				const directory = Uri.getNamespaceIri(this.uri.toString());
				const filePath = subjectIri.split('//')[1];
				const fileUrl = vscode.Uri.joinPath(vscode.Uri.parse(directory), filePath);

				// Allow navigating to the relative file.
				return '[' + filePath + '](' + fileUrl + ')';
			}
		}

		return subjectIri;
	}

	getResourceTooltip(subjectUri: string): vscode.MarkdownString {
		const iri = this.getResourceIri(subjectUri);
		const label = this.getResourceLabel(subjectUri);
		const description = this.getResourceDescription(subjectUri);

		let lines = [
			`**${label.value}**`,
			description?.value,
			iri
		];

		return new vscode.MarkdownString(lines.filter(line => line).join('\n\n'), true);
	}
}