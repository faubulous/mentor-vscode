import * as vscode from 'vscode';
import { Store } from '@faubulous/mentor-rdf';
import { WorkspaceUri } from '@src/providers/workspace-uri';
import { IWorkspaceIndexerService } from '@src/services/core';
import { FRAMEWORK_VOCABULARY_GRAPHS } from '@src/services/core/preset-graphs';
import { RepositoryConfigurationService } from '@src/services/core/configuration/repository-configuration-service';
import { IDocumentContextService } from '@src/services/document/document-context-service.interface';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { IDocumentFactory } from '@src/services/document/document-factory.interface';
import { Debouncer } from '@src/utilities/debounce';
import { isShapesGraph } from '@src/utilities/shacl';
import { ApplyingShapes } from './applying-shapes';
import { ShaclDocumentLocation } from './shacl-validation-configuration';
import { ValidationScopeResolver } from './validation-scope-resolver';

/**
 * The delay after a document was reloaded or indexing finished before the shapes graphs of the
 * workspace are compared with those of the last check.
 */
const SHAPES_GRAPH_CHECK_DELAY_MS = 300;

/**
 * Finds the shapes graphs of the workspace and tells which of them apply to a document: every
 * workspace file with shapes in it is a shapes graph, and applies to the whole workspace unless the
 * scopes and exclusions of the repository configuration restrict it. Also gives the graphs of the
 * workspace graph that documents are validated against.
 */
export class WorkspaceShapesGraphService implements vscode.Disposable {
	/**
	 * Whether a graph holds shapes, with the version of the graph it was checked at.
	 */
	private readonly _recognitions = new Map<string, { version: number; isShapesGraph: boolean }>();

	/**
	 * The shapes graphs found last, with the version of the store and the number of indexed
	 * documents they were found at, so that validating many documents lists them once.
	 */
	private _shapesGraphs: { storeVersion: number; contextCount: number; graphs: string[] } | undefined;

	/**
	 * The graphs of the workspace graph found last, with the version of the store, the number of
	 * indexed documents and the repository configuration they were found with.
	 */
	private _workspaceGraphs: { storeVersion: number; contextCount: number; configuration: unknown; graphs: ReadonlySet<string> } | undefined;

	/**
	 * The shapes graphs and their versions at the last check, to tell whether they changed.
	 */
	private _signature = '';

	private readonly _debouncer = new Debouncer(SHAPES_GRAPH_CHECK_DELAY_MS);

	private readonly _onDidChange = new vscode.EventEmitter<void>();

	/**
	 * Fires when the repository configuration changes, or a shapes graph is added, changed or
	 * removed, so that the documents need to be validated again.
	 */
	readonly onDidChange = this._onDidChange.event;

	private readonly _disposables: vscode.Disposable[] = [];

	constructor(
		private readonly _store: Store,
		private readonly _contextService: IDocumentContextService,
		private readonly _configurationService: RepositoryConfigurationService,
		indexerService: IWorkspaceIndexerService,
		private readonly _documentFactory: IDocumentFactory
	) {
		this._disposables.push(
			this._onDidChange,
			this._debouncer,
			this._configurationService.onDidChange(() => this._onDidChange.fire()),
			this._contextService.onDidChangeDocumentContext(() => this._scheduleCheck()),
			indexerService.onDidFinishIndexing(() => this._scheduleCheck())
		);
	}

	/**
	 * Gives the URIs of the workspace graphs that hold shapes, sorted.
	 */
	getShapesGraphs(): string[] {
		const storeVersion = this._store.version;
		const contextCount = Object.keys(this._contextService.contexts).length;

		if (this._shapesGraphs?.storeVersion === storeVersion && this._shapesGraphs.contextCount === contextCount) {
			return [...this._shapesGraphs.graphs];
		}

		const graphs = this._getWorkspaceGraphs();
		const result: string[] = [];

		for (const graph of graphs) {
			if (this._isShapesGraph(graph)) {
				result.push(graph);
			}
		}

		for (const graph of this._recognitions.keys()) {
			if (!graphs.has(graph)) {
				this._recognitions.delete(graph);
			}
		}

		result.sort();

		this._shapesGraphs = { storeVersion, contextCount, graphs: result };

		return [...result];
	}

	/**
	 * Gives the shapes that apply to a document.
	 * @param context The context of the document.
	 * @returns The applying shapes; none before the repository configuration was read, while it
	 * has been invalid since startup, for a document outside the workspace, and for a document
	 * that is excluded as data.
	 */
	getApplyingShapes(context: IDocumentContext): ApplyingShapes | undefined {
		const configuration = this._configurationService.configuration;
		const document = toLocation(context.graphIri);

		if (!configuration || !document) {
			return undefined;
		}

		const resolver = new ValidationScopeResolver(configuration.validation, this._getRdfExtensions());

		if (resolver.isExcludedAsData(document)) {
			return undefined;
		}

		const shapesGraphs = this.getShapesGraphs().filter(graph => {
			const location = toLocation(graph);

			return location !== undefined && resolver.appliesTo(location, document);
		});

		return {
			shapesGraphs,
			excludedShapes: resolver.getExcludedShapes(document),
			suppressions: resolver.getSuppressions(document),
		};
	}

	/**
	 * Gives the graphs of the workspace graph: those of the indexed workspace files and notebook
	 * cells that are not excluded as data, and those of the framework vocabularies Mentor ships,
	 * which are read for lookups such as super classes.
	 */
	getWorkspaceGraphs(): ReadonlySet<string> {
		const storeVersion = this._store.version;
		const contextCount = Object.keys(this._contextService.contexts).length;
		const configuration = this._configurationService.configuration;
		const cached = this._workspaceGraphs;

		if (cached?.storeVersion === storeVersion && cached.contextCount === contextCount && cached.configuration === configuration) {
			return cached.graphs;
		}

		const resolver = configuration ? new ValidationScopeResolver(configuration.validation, this._getRdfExtensions()) : undefined;
		const graphs = new Set(FRAMEWORK_VOCABULARY_GRAPHS.map(graph => graph.graphIri));

		for (const graph of this._getWorkspaceGraphs()) {
			const location = toLocation(graph);

			if (!location || !resolver?.isExcludedAsData(location)) {
				graphs.add(graph);
			}
		}

		this._workspaceGraphs = { storeVersion, contextCount, configuration, graphs };

		return graphs;
	}

	/**
	 * Gives the URIs of the graphs of the workspace files and notebook cells that are indexed.
	 */
	private _getWorkspaceGraphs(): Set<string> {
		const result = new Set<string>();

		for (const context of Object.values(this._contextService.contexts)) {
			if (context.graphIri.scheme === WorkspaceUri.uriScheme) {
				result.add(WorkspaceUri.toCanonicalString(context.graphIri));
			}
		}

		return result;
	}

	/**
	 * Whether a graph holds shapes, checked once per version of the graph.
	 * @param graph The graph URI.
	 */
	private _isShapesGraph(graph: string): boolean {
		const version = this._store.getGraphVersion(graph);
		const cached = this._recognitions.get(graph);

		if (cached?.version === version) {
			return cached.isShapesGraph;
		}

		const result = isShapesGraph(this._store, graph);

		this._recognitions.set(graph, { version, isShapesGraph: result });

		return result;
	}

	/**
	 * Gives the file extensions of the RDF documents, which extension-less globs match.
	 */
	private _getRdfExtensions(): string[] {
		return Object.entries(this._documentFactory.supportedExtensions)
			.filter(([, info]) => info.isTripleSource)
			.map(([extension]) => extension);
	}

	/**
	 * Compares the shapes graphs and their versions with those of the last check, after the
	 * reloads in progress settled, and fires {@link onDidChange} when they differ.
	 */
	private _scheduleCheck(): void {
		this._debouncer.schedule(() => {
			const signature = this.getShapesGraphs().map(graph => `${graph} ${this._store.getGraphVersion(graph)}`).join('\n');

			if (signature !== this._signature) {
				this._signature = signature;
				this._onDidChange.fire();
			}
		});
	}

	dispose(): void {
		for (const disposable of this._disposables) {
			disposable.dispose();
		}

		this._recognitions.clear();
		this._shapesGraphs = undefined;
		this._workspaceGraphs = undefined;
	}
}

/**
 * Gives the location of a workspace graph as the configuration names it: its path relative to the
 * workspace root, with the slug of a notebook cell as fragment.
 * @param graphIri The graph IRI.
 * @returns The location; none for a graph outside the workspace.
 */
function toLocation(graphIri: vscode.Uri | string): ShaclDocumentLocation | undefined {
	const uri = typeof graphIri === 'string' ? vscode.Uri.parse(graphIri) : graphIri;

	if (uri.scheme !== WorkspaceUri.uriScheme) {
		return undefined;
	}

	const workspaceUri = WorkspaceUri.toWorkspaceUri(uri);

	if (!workspaceUri) {
		return undefined;
	}

	return { path: workspaceUri.relativePath, fragment: workspaceUri.fragment || undefined };
}
