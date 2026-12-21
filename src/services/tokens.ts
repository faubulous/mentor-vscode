// Note: This file is separate from container.ts to avoid circular dependency issues.

/**
 * Enumeration of injection tokens for dependency injection.
 */
export enum ServiceToken {
	/** VS Code ExtensionContext for accessing extension APIs. */
	ExtensionContext = "ExtensionContext",
	/** RDF quad store for storing and querying triples. */
	Store = "Store",
	/** Repository for accessing vocabulary definitions. */
	VocabularyRepository = "VocabularyRepository",
	/** Factory for creating document contexts. */
	DocumentFactory = "DocumentFactory",
	/** Service for managing document contexts. */
	DocumentContextService = "DocumentContextService",
	/** Service that loads the read-only documents of the preset graphs on demand. */
	PresetDocumentService = "PresetDocumentService",
	/** Service that computes syntax and lint diagnostics for documents. */
	DocumentDiagnosticsService = "DocumentDiagnosticsService",
	/** Service for indexing workspace files. */
	WorkspaceIndexerService = "WorkspaceIndexerService",
	/** Service for discovering workspace files. */
	WorkspaceFileService = "WorkspaceFileService",
	/** Service that reads the repository configuration from .mentor/config.json. */
	RepositoryConfigurationService = "RepositoryConfigurationService",
	/** Service for secure credential storage. */
	CredentialStorageService = "CredentialStorageService",
	/** Service for managing SPARQL connections. */
	SparqlConnectionRegistry = "SparqlConnectionRegistry",
	/** Service for testing the reachability of SPARQL endpoint connections. */
	SparqlEndpointTester = "SparqlEndpointTester",
	/** Service for per-document and notebook-cell SPARQL connection and inference settings. */
	DocumentConnectionService = "DocumentConnectionService",
	/** Service for reading and resolving SPARQL store configurations. */
	StoreConfigService = "StoreConfigService",
	/** Serializer for SPARQL query results. */
	SparqlQueryResultSerializer = "SparqlQueryResultSerializer",
	/** Service for executing SPARQL queries. */
	SparqlQueryService = "SparqlQueryService",
	/** Service for looking up namespace prefixes. */
	PrefixLookupService = "PrefixLookupService",
	/** Service for downloading prefix definitions. */
	PrefixDownloaderService = "PrefixDownloaderService",
	/** Service for Turtle prefix definitions. */
	TurtlePrefixDefinitionService = "TurtlePrefixDefinitionService",
	/** Service for deprecating resources in Turtle documents. */
	TurtleDeprecationService = "TurtleDeprecationService",
	TurtlePropertyValueService = "TurtlePropertyValueService",
	/** Service for SPARQL prefix definitions. */
	SparqlPrefixDefinitionService = "SparqlPrefixDefinitionService",
	/** Dynamic settings that can be changed during runtime without persisting. */
	SettingsService = "SettingsService",
	/** Registry for all webview controllers. */
	WebviewControllerRegistry = "WebviewControllerRegistry",
	/** Controller for the SPARQL results webview. */
	SparqlResultsController = "SparqlResultsController",
	/** Service for discovering VS Code workspace files and their identifiers. */
	WorkspaceService = "WorkspaceService",
	/** Service for validating RDF documents against SHACL shapes. */
	ShaclProfileSettingsService = "ShaclProfileSettingsService",
	ShaclValidationService = "ShaclValidationService",
	/** Service that loads the bundled preset and user shape graphs into the store. */
	ShapeGraphService = "ShapeGraphService",
	/**
	 * Service that checks the IRIs of documents against the IRI shapes of the shapes graphs that
	 * apply to them.
	 */
	IriShapeService = "IriShapeService",
	/**
	 * Service that finds the shapes graphs of the workspace and where they apply.
	 */
	WorkspaceShapesGraphService = "WorkspaceShapesGraphService",
	/**
	 * Service that finds the focus nodes the shapes of a shape graph validate.
	 */
	ShapeTargetService = "ShapeTargetService",
	/** Settings-backed virtual file store for user-scoped files (mentor.files). */
	UserFileStore = "UserFileStore",
	/** Service for updating workspace: URI references across all indexed documents on rename. */
	ReferenceUpdateService = "ReferenceUpdateService",
	/** Service that extends the rename of an IRI to all other indexed documents. */
	WorkspaceRenameService = "WorkspaceRenameService",
	/** Controller for the custom Mentor settings panel. */
	SettingsPanelController = "SettingsPanelController",
	/** Generic navigation router between webview panels. */
	WebviewRouter = "WebviewRouter",
	/** Service that loads, caches, and retrieves named graphs for SPARQL connections. */
	GraphManagementService = "GraphManagementService",
	/** Service that runs registered settings migrations on activation. */
	SettingsMigrationService = "SettingsMigrationService",
	/** Controller for the Mentor Notebook kernel. */
	NotebookController = "NotebookController"
}
