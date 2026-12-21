import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { SH } from '@faubulous/mentor-rdf';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));
vi.mock('@faubulous/mentor-rdf-serializers', () => ({}));
vi.mock('@faubulous/mentor-rdf', async (importOriginal) => ({
	...await importOriginal<typeof import('@faubulous/mentor-rdf')>(),
	VocabularyRepository: class {},
}));

vi.mock('@src/utilities/vscode/config', () => ({
	getConfig: () => ({ get: (_k: string, d?: any) => d }),
}));

let mockSubscriptions: any[];
let mockWaitForIndexed: Mock;
let mockSupportedLanguages: Set<string>;
let mockDiagnosticCollectionDispose: ReturnType<typeof vi.fn>;
let mockDiagnosticCollectionClear: ReturnType<typeof vi.fn>;
let mockDiagnosticCollectionDelete: ReturnType<typeof vi.fn>;

vi.mock('tsyringe', () => ({
	container: { resolve: vi.fn(() => ({})) },
	injectable: () => (t: any) => t,
	inject: () => () => {},
	singleton: () => (t: any) => t,
}));

import * as vscode from 'vscode';
import { DocumentLintingService } from '@src/services/document/document-linting-service';

/** Constructs the service with the mocked dependencies. */
function makeService(): DocumentLintingService {
	return new DocumentLintingService(
		{ subscriptions: mockSubscriptions } as any,
		{ store: {} } as any,
		{ supportedLanguages: mockSupportedLanguages } as any,
		{ waitForIndexed: (...args: any[]) => mockWaitForIndexed(...args) } as any,
		{ contexts: {}, loadDocument: vi.fn() } as any,
	);
}

beforeEach(() => {
	mockSubscriptions = [];
	// Return a never-resolving promise to avoid callback side effects in tests
	mockWaitForIndexed = vi.fn(() => new Promise(() => {}));
	mockSupportedLanguages = new Set(['turtle', 'sparql', 'n3']);
	mockDiagnosticCollectionDispose = vi.fn();
	mockDiagnosticCollectionClear = vi.fn();
	mockDiagnosticCollectionDelete = vi.fn();

	(vscode.languages as any).createDiagnosticCollection = vi.fn(() => ({
		set: vi.fn(),
		delete: mockDiagnosticCollectionDelete,
		clear: mockDiagnosticCollectionClear,
		dispose: mockDiagnosticCollectionDispose,
	}));
});

describe('DocumentLintingService', () => {
	describe('constructor', () => {
		it('should create diagnostic collection', () => {
			makeService();
			expect(vscode.languages.createDiagnosticCollection).toHaveBeenCalledWith('mentor-linting');
		});

		it('should register itself with extension context subscriptions', () => {
			const service = makeService();
			expect(mockSubscriptions).toContain(service);
		});

		it('should call waitForIndexed on workspace indexer service', () => {
			makeService();
			expect(mockWaitForIndexed).toHaveBeenCalled();
		});
	});

	describe('dispose', () => {
		it('should dispose the diagnostic collection', () => {
			const service = makeService();
			service.dispose();
			expect(mockDiagnosticCollectionDispose).toHaveBeenCalled();
		});

		it('should dispose all registered disposables', () => {
			const service = makeService();

			// After waitForIndexed resolves and subscribeChangeEvents is called,
			// disposables are added. For now test that dispose doesn't throw.
			expect(() => service.dispose()).not.toThrow();
		});
	});
});

describe('DocumentLintingService lint state', () => {
	/**
	 * Creates a service whose initial lint of one open document has run, and returns a function
	 * that reports a document context change for it, with a spy on the document lint.
	 */
	async function setup() {
		const store = { version: 1 };
		const document = { uri: vscode.Uri.parse('file:///w/a.ttl'), languageId: 'turtle', version: 1 };
		let contextHandler: ((context: any) => void) | undefined;

		(vscode.workspace as any).textDocuments = [document];
		(vscode.workspace as any).notebookDocuments = [];

		const contextService = {
			contexts: {},
			loadDocument: vi.fn(),
			getDocumentContextFromUri: vi.fn(() => ({})),
			onDidChangeDocumentContext: vi.fn((handler: (context: any) => void) => {
				contextHandler = handler;
				return { dispose: () => {} };
			}),
		};

		const service = new DocumentLintingService(
			{ subscriptions: mockSubscriptions } as any,
			{ store } as any,
			{ supportedLanguages: mockSupportedLanguages } as any,
			{ waitForIndexed: async () => {} } as any,
			contextService as any,
		);

		// Let the initial lint after indexing run.
		await new Promise(resolve => setTimeout(resolve, 0));

		const lint = vi.spyOn(service as any, '_validateDocument');
		const changeContext = () => contextHandler!({ uri: document.uri });

		return { service, store, document, lint, changeContext };
	}

	it('does not lint a document again when neither it nor the store changed', async () => {
		const { lint, changeContext } = await setup();

		changeContext();

		expect(lint).not.toHaveBeenCalled();
	});

	it('lints a document again when the store changed', async () => {
		const { store, lint, changeContext } = await setup();

		store.version = 2;
		changeContext();

		expect(lint).toHaveBeenCalledTimes(1);
	});

	it('lints a document again when it changed', async () => {
		const { document, lint, changeContext } = await setup();

		document.version = 2;
		changeContext();

		expect(lint).toHaveBeenCalledTimes(1);
	});

	it('lints a reopened document again, whose diagnostics were deleted on close', async () => {
		const { service, document, lint, changeContext } = await setup();

		(service as any)._onDocumentClosed(document);
		changeContext();

		expect(lint).toHaveBeenCalledTimes(1);
	});
});

describe('DocumentLintingService IRI shapes', () => {
	/**
	 * Creates a service over one open document whose IRI validation gives the given results and shape
	 * problems, and returns the diagnostics it published and the handler of shape changes.
	 */
	async function setup(results: any[], problems: any[] = []) {
		const document = { uri: vscode.Uri.parse('file:///w/a.ttl'), languageId: 'turtle', version: 1 };
		const set = vi.fn();
		const del = vi.fn();
		let shapesHandler: (() => void) | undefined;

		(vscode.languages as any).createDiagnosticCollection = vi.fn(() => ({ set, delete: del, clear: vi.fn(), dispose: vi.fn() }));
		(vscode.workspace as any).textDocuments = [document];
		(vscode.workspace as any).notebookDocuments = [];

		const subjects = { first: (iri: string) => iri === 'https://example.org/plant#Pump' ? { start: { line: 4, character: 0 }, end: { line: 4, character: 5 } } : undefined };
		const context = { uri: document.uri, graphIri: vscode.Uri.parse('workspace:///a.ttl'), subjects };
		const unopenedContext = { uri: vscode.Uri.parse('file:///w/b.ttl'), graphIri: vscode.Uri.parse('workspace:///b.ttl'), subjects };
		const cellContext = { uri: vscode.Uri.parse('vscode-notebook-cell:/w/c.mnb#cell'), graphIri: vscode.Uri.parse('workspace:///c.mnb#cell'), subjects };

		const contextService = {
			contexts: { [document.uri.toString()]: context, [unopenedContext.uri.toString()]: unopenedContext, [cellContext.uri.toString()]: cellContext },
			getDocumentContextFromUri: vi.fn(() => context),
			onDidChangeDocumentContext: vi.fn(() => ({ dispose: () => {} })),
		};

		const iriShapes = {
			validateDocument: vi.fn(async () => results),
			validateUnopenedDocument: vi.fn(async () => results),
			getShapeProblems: vi.fn(async () => problems),
			getResultRange: vi.fn((resultContext: typeof context, result: { focusNode?: { value: string } }) => result.focusNode ? resultContext.subjects.first(result.focusNode.value) : undefined),
			clearValidationResults: vi.fn(),
			onDidChangeShapes: vi.fn((handler: () => void) => {
				shapesHandler = handler;
				return { dispose: () => {} };
			}),
		};

		const service = new DocumentLintingService(
			{ subscriptions: mockSubscriptions } as any,
			{ store: { version: 1 } } as any,
			{ supportedLanguages: mockSupportedLanguages } as any,
			{ waitForIndexed: async () => {}, onDidFinishIndexing: vi.fn(() => ({ dispose: () => {} })) } as any,
			contextService as any,
			iriShapes as any,
		);

		await new Promise(resolve => setTimeout(resolve, 0));

		const published = (): vscode.Diagnostic[] => set.mock.calls.filter(call => call[0] === document.uri)[0][1];
		const checkUnopened = () => (service as any)._checkUnopenedDocuments() as Promise<void>;

		return { service, document, unopenedContext, contextService, published, set, del, iriShapes, checkUnopened, shapesHandler: () => shapesHandler!() };
	}

	it('publishes a validation result where the IRI shape service places it', async () => {
		const { published } = await setup([
			{ code: 'NonconformingIri', focusNode: { value: 'https://example.org/plant#Pump' }, severity: SH.Warning, message: 'Should be :WaterPump.' },
		]);

		const [diagnostic] = published();

		expect(diagnostic.code).toBe('NonconformingIri');
		expect(diagnostic.source).toBe('Mentor');
		expect(diagnostic.message).toBe('Should be :WaterPump.');
		expect(diagnostic.severity).toBe(vscode.DiagnosticSeverity.Warning);
		expect(diagnostic.range.start.line).toBe(4);
	});

	it('publishes a validation result about the document at its start, with its severity', async () => {
		const { published } = await setup([
			{ code: 'IriCollision', severity: SH.Violation, message: 'Taken.' },
		]);

		const [diagnostic] = published();

		expect(diagnostic.severity).toBe(vscode.DiagnosticSeverity.Error);
		expect(diagnostic.range.start.line).toBe(0);
	});

	it('publishes the problems in the IRI shapes of a shape graph as errors', async () => {
		const { published } = await setup([], [
			{ code: 'InvalidIriTemplate', focusNode: 'https://example.org/plant#Pump', message: 'Bad template.' },
		]);

		const [diagnostic] = published();

		expect(diagnostic.code).toBe('InvalidIriTemplate');
		expect(diagnostic.source).toBe('Mentor');
		expect(diagnostic.severity).toBe(vscode.DiagnosticSeverity.Error);
	});

	it('checks the open documents again when the shapes change', async () => {
		const { iriShapes, shapesHandler } = await setup([]);

		iriShapes.validateDocument.mockClear();
		shapesHandler();

		await new Promise(resolve => setTimeout(resolve, 0));

		expect(iriShapes.validateDocument).toHaveBeenCalledTimes(1);
	});

	const RESULT = { code: 'NonconformingIri', focusNode: { value: 'https://example.org/plant#Pump' }, severity: SH.Warning, message: 'Should be :WaterPump.' };

	it('checks the workspace files that are not open, without the open documents and notebook cells', async () => {
		const { iriShapes, unopenedContext, set, checkUnopened } = await setup([RESULT]);

		await checkUnopened();

		expect(iriShapes.validateUnopenedDocument.mock.calls.map(call => (call as any[])[0])).toEqual([unopenedContext]);
		expect(set).toHaveBeenCalledWith(unopenedContext.uri, [expect.objectContaining({ code: 'NonconformingIri' })]);
	});

	it('removes the diagnostics of a file that is no longer indexed', async () => {
		const { unopenedContext, contextService, del, checkUnopened } = await setup([RESULT]);

		await checkUnopened();

		delete (contextService.contexts as any)[unopenedContext.uri.toString()];

		await checkUnopened();

		expect(del).toHaveBeenCalledWith(expect.objectContaining({ path: unopenedContext.uri.path }));
	});

	it('checks a closed workspace file in the background', async () => {
		const { service, document, iriShapes } = await setup([RESULT]);

		(vscode.workspace as any).textDocuments = [];
		(service as any)._onDocumentClosed(document);

		await new Promise(resolve => setTimeout(resolve, 0));

		expect(iriShapes.validateUnopenedDocument).toHaveBeenCalledWith(expect.objectContaining({ uri: document.uri }));
	});
});
