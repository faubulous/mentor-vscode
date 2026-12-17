import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import 'reflect-metadata';

import * as vscode from 'vscode';
import { container } from 'tsyringe';
import { OWL, RDF, RDFS, Store, VocabularyRepository, _OWL, _RDF, _RDFS } from '@faubulous/mentor-rdf';
import { RdfSyntax } from '@faubulous/mentor-rdf-parsers';
import { ServiceToken } from '@src/services/tokens';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { IDocumentContextService } from '@src/services/document/document-context-service.interface';
import { TokenDelivery } from '@src/services/document/document-token-source.interface';
import { createMockWebviewPanel } from '@src/utilities/mocks/vscode';
import { EditableTextDocument, applyWorkspaceEditTo, createEditableTextDocument, createMockDocumentContext, createMockDocumentContextService, createTurtleDocument } from '@src/utilities/mocks/factories';
import { FormEditorHostMessage, FormEditorWebviewMessage } from './form-editor-messages';
import { FormEditorSession } from './form-editor-session';
import { ResourceCardBodyData } from './form-editor-model';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { IPrefixLookupService } from '@src/services/document/prefix-lookup-service.interface';
import { PredicateRangeResolver } from '@src/services/vocabulary/predicate-range-resolver';
import { PropertySchemaService } from '@src/services/vocabulary/property-schema-service';
import { DocumentUsageService } from '@src/services/vocabulary/document-usage-service';
import { StoreIconResolver } from '@src/services/vocabulary/store-icon-resolver';
import { TermCatalogueService } from '@src/services/vocabulary/term-catalogue-service';
import { TermRelevanceService } from '@src/services/vocabulary/term-relevance-service';
import { registerResourceCardService } from '@src/utilities/mocks/resource-card-fixtures';

const EX = 'http://example.org/';
const PREAMBLE = `@prefix ex: <${EX}> .\n\n`;
const URI = 'file:///workspace/test.ttl';
const RENAME_PROVIDER = 'vscode.executeDocumentRenameProvider';

/**
 * A webview panel whose posted messages can be read and into which messages can be sent.
 */
interface TestPanel {
	panel: vscode.WebviewPanel;
	posted: FormEditorHostMessage[];
	receive(message: FormEditorWebviewMessage): Promise<void>;
}

/**
 * Create a panel stub recording what the session posts.
 */
function createPanel(): TestPanel {
	const panel = createMockWebviewPanel();
	const posted: FormEditorHostMessage[] = [];

	panel.webview.postMessage = async (message: FormEditorHostMessage) => {
		posted.push(message);

		return true;
	};

	return {
		panel: panel as unknown as vscode.WebviewPanel,
		posted,
		receive: async message => {
			panel.webview.__receive(message);
			await new Promise(resolve => setTimeout(resolve, 0));
		}
	};
}

/**
 * Create a session over a Turtle body, with its parsed context registered for the document.
 * @param body The statements, written after the prefix declarations.
 * @param context The context of the document, in place of the parsed one.
 * @param services The members of the document context service a test controls.
 */
async function createSession(body: string, context?: IDocumentContext, services: Partial<IDocumentContextService> = {}): Promise<{ session: FormEditorSession; document: EditableTextDocument; context: IDocumentContext } & TestPanel> {
	const document = createEditableTextDocument(PREAMBLE + body, { uri: URI });
	const turtle = createTurtleDocument(URI, RdfSyntax.Turtle);

	turtle.parse(document.getText());
	container.registerInstance(ServiceToken.DocumentContextService, createMockDocumentContextService({ contexts: { [URI]: context ?? turtle }, ...services }));
	registerResourceCardService();

	const testPanel = createPanel();
	const extensionContext = { subscriptions: [], extensionUri: vscode.Uri.parse('file:///extension') } as unknown as vscode.ExtensionContext;
	const session = new FormEditorSession(extensionContext, document, testPanel.panel);

	await session.initialize();

	return { session, document, context: context ?? turtle, ...testPanel };
}

/**
 * What the label rule did when a resource was given a new label through the form.
 */
interface Relabelled {
	/**
	 * The local parts Mentor's rename provider was asked for.
	 */
	renamedTo: string[];

	/**
	 * The text of the document after the edit.
	 */
	text: string;

	/**
	 * How many workspace edits were applied, each one undo step.
	 */
	edits: number;

	/**
	 * The renames the webview was told of.
	 */
	renamed: Extract<FormEditorHostMessage, { id: 'ResourceRenamed' }>[];

	/**
	 * The messages of the status bar.
	 */
	status: string[];
}

/**
 * Give a resource a new label through the form, with a rename provider that renames every
 * prefixed name of the resource in the document, and tell what the label rule did.
 * @param body The statements, written after the prefix declarations.
 * @param localName The local name of the resource.
 * @param label The new label, which replaces the labels the resource has.
 * @returns What the label rule did.
 */
async function relabel(body: string, localName: string, label: ReturnType<typeof RdfDataFactory.literal>): Promise<Relabelled> {
	const text = `@prefix owl: <${_OWL}> .\n@prefix rdfs: <${_RDFS}> .\n${body}`;
	const context = createTurtleDocument(URI, RdfSyntax.Turtle);

	context.predicates.label.push(RDFS.label);
	context.parse(PREAMBLE + text);

	const { session, document, posted, receive } = await createSession(text, context);
	const executeCommand = vi.spyOn(vscode.commands, 'executeCommand').mockImplementation(async (command: string, ...args: unknown[]) => command === RENAME_PROVIDER ? _renameEditOf(document, localName, args[2] as string) : undefined);
	const applyEdit = vi.spyOn(vscode.workspace, 'applyEdit').mockImplementation(async edit => applyWorkspaceEditTo(edit, document));
	const setStatusBarMessage = vi.spyOn(vscode.window, 'setStatusBarMessage');

	await receive({ id: 'Ready' });
	await session.applyEdit('e1', 1, [{ op: 'setValues', subject: RdfDataFactory.namedNode(`${EX}${localName}`), predicate: RDFS.label, values: [{ kind: 'term', term: label }] }]);

	return {
		renamedTo: executeCommand.mock.calls.filter(call => call[0] === RENAME_PROVIDER).map(call => call[3] as string),
		text: document.getText(),
		edits: applyEdit.mock.calls.length,
		renamed: postedOf(posted, 'ResourceRenamed'),
		status: setStatusBarMessage.mock.calls.map(call => call[0])
	};
}

/**
 * The edit Mentor's rename provider gives for a resource: every prefixed name of it in the
 * document gets the new local part.
 * @param document The document.
 * @param localName The local name of the resource.
 * @param localPart The new local part.
 * @returns The edit.
 */
function _renameEditOf(document: EditableTextDocument, localName: string, localPart: string): vscode.WorkspaceEdit {
	const edit = new vscode.WorkspaceEdit();
	const name = `ex:${localName}`;
	const text = document.getText();

	for (let offset = text.indexOf(name); offset >= 0; offset = text.indexOf(name, offset + name.length)) {
		const start = offset + 'ex:'.length;

		edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(start + localName.length)), localPart);
	}

	return edit;
}

/**
 * The messages of one kind the session posted.
 */
/**
 * A store whose version a test sets, the token source whose deliveries it fires, and a load of the
 * document's triples it finishes, all registered for a session created after.
 */
function registerLoadingServices() {
	// Like the store of Mentor without a reasoner, which refuses to read inferred triples.
	const store = {
		version: 1,
		matchAll: (_graphs: unknown, _subject: unknown, _predicate: unknown, _object: unknown, includeInferred?: boolean) => {
			if (includeInferred) {
				throw new Error('Reasoner is not available to include inferred triples.');
			}

			return [];
		}
	};
	const deliveries = new vscode.EventEmitter<TokenDelivery>();
	const settingListeners: (() => void)[] = [];
	let loading = false;
	let finishLoad = (): void => undefined;
	let load = Promise.resolve();

	const startLoad = (): void => {
		loading = true;
		load = new Promise(resolve => finishLoad = () => {
			loading = false;
			resolve();
		});
	};

	container.registerInstance(ServiceToken.VocabularyRepository, { store } as never);
	container.registerInstance(ServiceToken.DocumentTokenSource, {
		onDidDeliverTokens: deliveries.event,
		// A delivered parse starts the load of the triples of the document, as Mentor reloads them.
		deliverTokens: (uri: string) => {
			startLoad();
			deliveries.fire({ uri } as TokenDelivery);
		},
		refreshTokens: () => false
	} as never);
	container.registerInstance(ServiceToken.SettingsService, {
		onDidChange: (_key: string, listener: () => void) => {
			settingListeners.push(listener);

			return { dispose: () => undefined };
		},
		set: () => settingListeners.forEach(listener => listener())
	} as never);

	return {
		store,
		services: { isLoading: () => loading, waitUntilLoaded: () => load },
		deliver: () => deliveries.fire({ uri: URI } as TokenDelivery),
		startLoad,
		finishLoad: () => finishLoad(),
		changeLanguage: () => settingListeners.forEach(listener => listener())
	};
}

/**
 * Let the promises of the session settle.
 */
async function settle(): Promise<void> {
	await new Promise(resolve => setTimeout(resolve, 0));
}

function postedOf<K extends FormEditorHostMessage['id']>(posted: FormEditorHostMessage[], id: K): Extract<FormEditorHostMessage, { id: K }>[] {
	return posted.filter((message): message is Extract<FormEditorHostMessage, { id: K }> => message.id === id);
}

/**
 * Ask the session for the statements about resources, as the webview does.
 * @returns The statements it posted in answer.
 */
async function requestStatements(panel: TestPanel, resources: (NamedNode | BlankNode)[]): Promise<ResourceCardBodyData[]> {
	await panel.receive({ id: 'ResourceRequest', resources });

	return lastResponseOf(panel).cardBodies;
}

/**
 * The last answer the session posted to a request for resources.
 * @returns The answer.
 */
function lastResponseOf(panel: TestPanel): Extract<FormEditorHostMessage, { id: 'ResourceResponse' }> {
	const responses = postedOf(panel.posted, 'ResourceResponse');

	return responses[responses.length - 1];
}

/**
 * Register the term catalogue a session searches, as Mentor registers it: over a repository of a
 * store, with a prefix lookup that proposes no prefix and an index that is complete.
 * @param store The store.
 */
function registerCatalogueServices(store: Store): void {
	const vocabulary = new VocabularyRepository(store);
	const prefixLookup = { getPrefixForIri: (_document: string, _namespace: string, fallback: string) => fallback } as unknown as IPrefixLookupService;
	const icons = new StoreIconResolver(store);
	const schema = new PropertySchemaService(store);
	const ranges = new PredicateRangeResolver(store, schema);
	const usage = new DocumentUsageService(store);

	container.registerInstance(ServiceToken.VocabularyRepository, vocabulary);
	container.registerInstance(ServiceToken.StoreIconResolver, icons);
	container.registerInstance(ServiceToken.PredicateRangeResolver, ranges);
	container.registerInstance(ServiceToken.TermCatalogueService, new TermCatalogueService(vocabulary, prefixLookup, icons, new TermRelevanceService(store, schema, usage), schema, usage, () => Promise.resolve()));
}

describe('FormEditorSession', () => {
	beforeEach(() => {
		container.reset();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('posts the snapshot once the webview is ready', async () => {
		const { posted, receive } = await createSession('ex:A a ex:Class .\nex:B a ex:Class .\n');

		expect(postedOf(posted, 'DocumentSnapshot')).toHaveLength(0);

		await receive({ id: 'Ready' });

		const [message] = postedOf(posted, 'DocumentSnapshot');

		expect(message.snapshot.resources.map(resource => resource.prefixedName)).toEqual(['ex:A', 'ex:B']);
		expect(message.snapshot.readOnly).toBeUndefined();
	});

	it('does not post the same snapshot twice', async () => {
		const { posted, receive } = await createSession('ex:A a ex:Class .\n');

		await receive({ id: 'Ready' });
		await receive({ id: 'Ready' });

		expect(postedOf(posted, 'DocumentSnapshot')).toHaveLength(2);
		expect(postedOf(posted, 'DocumentSnapshot')[0].snapshot).toBe(postedOf(posted, 'DocumentSnapshot')[1].snapshot);
	});

	it('tells the webview the keys of its commands once it is ready, and again when the user binds them anew', async () => {
		const changes = new vscode.EventEmitter<void>();
		let removeKey = 'ctrl+shift+k';

		container.registerInstance(ServiceToken.KeybindingService, {
			onDidChange: changes.event,
			getKeybindings: async (commandIds: readonly string[]) => ({
				[commandIds[0]]: 'alt+n',
				'mentor.command.formEditor.remove': removeKey
			})
		});

		const { posted, receive } = await createSession('ex:A a ex:Class .\n');

		await receive({ id: 'Ready' });

		expect(postedOf(posted, 'Keybindings')[0].keybindings).toEqual({ insertBelow: 'alt+n', remove: 'ctrl+shift+k' });

		removeKey = 'alt+delete';
		changes.fire();
		await settle();

		expect(postedOf(posted, 'Keybindings')[1].keybindings.remove).toBe('alt+delete');
	});

	it('serves the properties of the requested resources and names the missing ones', async () => {
		const { posted, receive } = await createSession('ex:A a ex:Class ; ex:p "x" .\n');

		await receive({ id: 'Ready' });
		await receive({ id: 'ResourceRequest', resources: [RdfDataFactory.namedNode(`${EX}A`), RdfDataFactory.namedNode(`${EX}missing`)] });

		const [message] = postedOf(posted, 'ResourceResponse');

		expect(message.cardBodies).toHaveLength(1);
		expect(message.cardBodies[0].predicates.map(property => property.predicate.term)).toEqual([RdfDataFactory.namedNode(RDF.type), RdfDataFactory.namedNode(`${EX}p`)]);
		expect(message.missing).toEqual([RdfDataFactory.namedNode(`${EX}missing`)]);
	});

	it('serves what the store states about resources the document does not define, as read-only cards, only when asked', async () => {
		const store = new Store();

		store.loadTurtle(`@prefix owl: <${_OWL}> .\n@prefix rdfs: <${_RDFS}> .\n<${EX}Tree> a owl:Class ; rdfs:label "Tree" ; rdfs:subClassOf <${EX}Plant> .\n`, 'http://example.org/vocabulary', false);
		container.registerInstance(ServiceToken.VocabularyRepository, { store } as never);

		const { posted, receive } = await createSession('ex:A a ex:Class .\n');
		const tree = RdfDataFactory.namedNode(`${EX}Tree`);
		const unknown = RdfDataFactory.namedNode(`${EX}Unknown`);

		await receive({ id: 'Ready' });
		await receive({ id: 'ResourceRequest', resources: [tree] });
		await receive({ id: 'ResourceRequest', resources: [tree, unknown], source: 'store' });

		const [fromDocument, fromStore] = postedOf(posted, 'ResourceResponse');

		expect(fromDocument.missing).toEqual([tree]);
		expect(fromDocument.source).toBeUndefined();
		expect(fromStore.source).toBe('store');
		expect(fromStore.missing).toEqual([unknown]);
		expect(fromStore.cardHeaders?.map(cardHeader => [cardHeader.subject, cardHeader.typeIri])).toEqual([[tree, OWL.Class]]);
		expect(fromStore.cardBodies[0].predicates.map(property => property.predicate.term.value)).toEqual([RDF.type, RDFS.label, RDFS.subClassOf]);
		expect(fromStore.cardBodies[0].predicates.flatMap(property => property.values).every(value => !value.editable && value.anchor === undefined)).toBe(true);
	});

	it('answers a term search with the terms of the workspace that match, under the id of the request', async () => {
		const store = new Store();

		store.loadTurtle(`@prefix rdf: <${_RDF}> .\n<${EX}height> a rdf:Property .\n<${EX}width> a rdf:Property .\n`, 'http://example.org/vocabulary', false);
		registerCatalogueServices(store);

		const { posted, receive } = await createSession('ex:A a ex:Class .\n');

		await receive({ id: 'TermSearch', requestId: 7, targetType: 'predicate', text: 'hei', limit: 10 });

		const [result] = postedOf(posted, 'TermSearchResult');

		expect(result.requestId).toBe(7);
		expect(result.options.map(option => [option.subject.value, option.prefixedName, option.source])).toEqual([[`${EX}height`, 'ex:height', 'declared']]);
	});

	it('answers a request for the languages of the workspace, the most used first, under the id of the request', async () => {
		const store = new Store();

		store.loadTurtle(`<${EX}Tree> <${EX}label> "Arbre"@fr, "Baum"@de, "Ein Baum"@de .\n`, 'http://example.org/labels', false);
		registerCatalogueServices(store);

		const { posted, receive } = await createSession('ex:A a ex:Class .\n');

		await receive({ id: 'WorkspaceLanguagesRequest', requestId: 3 });

		expect(postedOf(posted, 'WorkspaceLanguagesResponse')).toEqual([{ id: 'WorkspaceLanguagesResponse', requestId: 3, languages: ['de', 'fr'] }]);
	});

	it('answers a request for the languages of a statement with those the document uses with its predicate first', async () => {
		const store = new Store();

		store.loadTurtle(`<${EX}Tree> <${EX}label> "Arbre"@fr, "Baum"@de, "Ein Baum"@de .\n`, 'http://example.org/labels', false);
		store.loadTurtle(`<${EX}A> <${EX}label> "A"@en .\n`, URI, false);
		registerCatalogueServices(store);

		const body = 'ex:A a ex:Class ; ex:label "A"@en .\n';
		const context = createTurtleDocument(URI, RdfSyntax.Turtle);

		context.graphs.push(URI);
		context.parse(PREAMBLE + body);

		const { posted, receive } = await createSession(body, context);

		await receive({ id: 'WorkspaceLanguagesRequest', requestId: 4, statement: { subject: RdfDataFactory.namedNode(`${EX}B`), predicate: `${EX}label` } });

		expect(postedOf(posted, 'WorkspaceLanguagesResponse')[0].languages.slice(0, 3)).toEqual(['en', 'de', 'fr']);
	});

	it('tells the webview when the document cannot be shown', async () => {
		const { posted } = await createSession('ex:A a ex:Class .\n', createMockDocumentContext());

		const [message] = postedOf(posted, 'DocumentSnapshot');

		expect(message.snapshot.readOnly).toBe('unsupportedSyntax');
		expect(message.snapshot.resources).toEqual([]);
	});

	it('applies an edit and publishes the new snapshot before the confirmation', async () => {
		const { session, document, posted, receive } = await createSession('ex:s ex:p "old" .\n');

		vi.spyOn(vscode.workspace, 'applyEdit').mockImplementation(async edit => applyWorkspaceEditTo(edit, document));

		await receive({ id: 'Ready' });

		const outcome = await session.applyEdit('e1', 1, [{ op: 'setValues', subject: RdfDataFactory.namedNode(`${EX}s`), predicate: `${EX}p`, values: [{ kind: 'term', term: RdfDataFactory.literal('new') }] }]);

		expect(outcome).toMatchObject({ ok: true, version: 2 });
		expect(document.getText()).toBe(`${PREAMBLE}ex:s ex:p "new" .\n`);

		const snapshots = postedOf(posted, 'DocumentSnapshot');
		const [applied] = postedOf(posted, 'EditApplied');

		expect(snapshots[1].snapshot.version).toBe(2);
		expect(posted.indexOf(snapshots[1])).toBeLessThan(posted.indexOf(applied));
	});

	it('keeps the snapshot of the last parse until the text it was parsed from is the current one', async () => {
		const { posted, receive, document } = await createSession('ex:s ex:p "old" .\n');

		await receive({ id: 'Ready' });
		document.setText(`${PREAMBLE}# a line above\nex:s ex:p "old" .\n`);
		await receive({ id: 'Ready' });

		expect(postedOf(posted, 'DocumentSnapshot').map(message => message.snapshot.version)).toEqual([1, 1]);
	});

	it('lets a document that parses be edited, whatever error diagnostics it has', async () => {
		vi.spyOn(vscode.languages, 'getDiagnostics').mockReturnValue([new vscode.Diagnostic(new vscode.Range(0, 0, 0, 1), 'A lint finding', vscode.DiagnosticSeverity.Error)] as unknown as ReturnType<typeof vscode.languages.getDiagnostics>);

		const { posted, receive } = await createSession('ex:A a ex:Class .\n');

		await receive({ id: 'Ready' });

		expect(postedOf(posted, 'DocumentSnapshot')[0].snapshot).toMatchObject({ readOnly: undefined, problems: [] });
	});

	it('shows a document that does not parse read only, pointing at where it does not', async () => {
		const { posted, receive } = await createSession('ex:A a ex:Class\n');

		await receive({ id: 'Ready' });

		const { snapshot } = postedOf(posted, 'DocumentSnapshot')[0];

		expect(snapshot.readOnly).toBe('syntaxErrors');
		expect(snapshot.problems.length).toBeGreaterThan(0);
		expect(snapshot.problems[0].line).toBeGreaterThanOrEqual(2);
	});

	it('lets a document that states nothing but prefixes be edited', async () => {
		const { posted, receive } = await createSession('');

		await receive({ id: 'Ready' });

		expect(postedOf(posted, 'DocumentSnapshot')[0].snapshot.readOnly).toBeUndefined();
	});

	it('rejects an edit against a stale version and sends the current snapshot along', async () => {
		const { posted, receive } = await createSession('ex:s ex:p "old" .\n');

		await receive({ id: 'Ready' });
		await receive({ id: 'ApplyEdit', editId: 'e1', baseVersion: 7, operations: [] });

		const [rejected] = postedOf(posted, 'EditRejected');

		expect(rejected).toMatchObject({ editId: 'e1', problem: { kind: 'staleVersion' }, version: 1 });
	});

	it('revives the terms of an edit it receives, which arrive as plain data', async () => {
		const { session, receive } = await createSession('ex:s ex:p "old" .\n');
		const applyEdit = vi.spyOn(session, 'applyEdit');
		const subject = RdfDataFactory.namedNode(`${EX}s`);
		const operations = JSON.parse(JSON.stringify([{ op: 'setValues', subject, predicate: `${EX}p`, values: [{ kind: 'term', term: RdfDataFactory.literal('new') }] }]));

		await receive({ id: 'Ready' });
		await receive({ id: 'ApplyEdit', editId: 'e1', baseVersion: 1, operations });

		const [operation] = applyEdit.mock.calls[0][2] as { subject: typeof subject }[];

		expect(operation.subject.equals(subject)).toBe(true);
	});

	it('forwards reveal and filter requests to the webview', async () => {
		const { session, posted } = await createSession('ex:A a ex:Class .\n');
		const resource = RdfDataFactory.namedNode(`${EX}A`);

		session.revealResource(resource);
		session.filterResources('Classes', [resource]);

		expect(postedOf(posted, 'ScrollToResource')).toEqual([{ id: 'ScrollToResource', resource }]);
		expect(postedOf(posted, 'FilterResources')).toEqual([{ id: 'FilterResources', label: 'Classes', resources: [resource] }]);
	});

	it('names a resource of the document by its IRI or by the identifier of its blank node, and nothing it does not describe', async () => {
		const testSession = await createSession('ex:A ex:p [ ex:q "x" ] .\n_:b ex:p ex:B .\n');
		const { session, posted } = testSession;

		await testSession.receive({ id: 'Ready' });

		const [snapshot] = postedOf(posted, 'DocumentSnapshot');
		const labelled = snapshot.snapshot.resources.find(resource => resource.subject.termType === 'BlankNode')!.subject;

		expect(session.resourceNamed(`${EX}A`)).toEqual(RdfDataFactory.namedNode(`${EX}A`));
		expect(session.resourceNamed(labelled.value)).toEqual(labelled);
		expect(session.resourceNamed(`${EX}Unknown`)).toBeUndefined();
		expect(session.resourceNamed('nowhere')).toBeUndefined();
	});

	it('reveals a blank node written inside another resource by the card it is written in', async () => {
		const testSession = await createSession('ex:A ex:p [ ex:q [ ex:r "x" ] ] .\n_:b ex:p ex:B .\n');
		const { session, posted } = testSession;

		await testSession.receive({ id: 'Ready' });

		const [snapshot] = postedOf(posted, 'DocumentSnapshot');
		const owner = RdfDataFactory.namedNode(`${EX}A`);
		const labelled = snapshot.snapshot.resources.find(resource => resource.subject.termType === 'BlankNode')!.subject;
		const [cardBody] = await requestStatements(testSession, [owner]);
		const outer = cardBody.predicates[0].values[0].term as BlankNode;
		const [outerCardBody] = await requestStatements(testSession, [outer]);
		const inner = outerCardBody.predicates[0].values[0].term as BlankNode;

		session.revealResource(inner);
		session.revealResource(labelled);
		session.filterResources('Nodes', [outer, inner, labelled]);

		expect(postedOf(posted, 'ScrollToResource').map(message => message.resource)).toEqual([owner, labelled]);
		expect(postedOf(posted, 'FilterResources')[0].resources).toEqual([owner, labelled]);
	});

	it('rebuilds the snapshot of a delivered parse once the triples of the document are loaded', async () => {
		const loading = registerLoadingServices();
		const { posted, receive } = await createSession('ex:A ex:p "x" .\n', undefined, loading.services);

		await receive({ id: 'Ready' });

		loading.startLoad();
		loading.deliver();
		await settle();

		expect(postedOf(posted, 'DocumentSnapshot')).toHaveLength(1);

		loading.store.version = 2;
		loading.finishLoad();
		await settle();

		expect(postedOf(posted, 'DocumentSnapshot')).toHaveLength(2);
	});

	it('answers the deliveries made while it waits for the load with one snapshot', async () => {
		const loading = registerLoadingServices();
		const { posted, receive } = await createSession('ex:A ex:p "x" .\n', undefined, loading.services);

		await receive({ id: 'Ready' });

		loading.startLoad();
		loading.deliver();
		loading.deliver();
		loading.store.version = 2;
		loading.finishLoad();
		await settle();

		expect(postedOf(posted, 'DocumentSnapshot')).toHaveLength(2);
	});

	it('publishes one snapshot of an edit once its triples are loaded and inferred, before the confirmation', async () => {
		const loading = registerLoadingServices();
		const { session, document, posted, receive } = await createSession('ex:s ex:p "old" .\n', undefined, loading.services);

		vi.spyOn(vscode.workspace, 'applyEdit').mockImplementation(async edit => applyWorkspaceEditTo(edit, document));
		await receive({ id: 'Ready' });

		const applying = session.applyEdit('e1', 1, [{ op: 'setValues', subject: RdfDataFactory.namedNode(`${EX}s`), predicate: `${EX}p`, values: [{ kind: 'term', term: RdfDataFactory.literal('new') }] }]);

		await settle();

		expect(postedOf(posted, 'DocumentSnapshot')).toHaveLength(1);
		expect(postedOf(posted, 'EditApplied')).toHaveLength(0);

		loading.store.version = 2;
		loading.finishLoad();
		await applying;
		await settle();

		const snapshots = postedOf(posted, 'DocumentSnapshot');

		expect(snapshots.map(message => message.snapshot.version)).toEqual([1, 2]);
		expect(posted.indexOf(snapshots[1])).toBeLessThan(posted.indexOf(postedOf(posted, 'EditApplied')[0]));
	});

	it('parses a text that changed while the edit waited for the load, so the confirmation follows a snapshot of it', async () => {
		const loading = registerLoadingServices();
		const { session, document, posted, receive } = await createSession('ex:s ex:p "old" .\n', undefined, loading.services);

		vi.spyOn(vscode.workspace, 'applyEdit').mockImplementation(async edit => applyWorkspaceEditTo(edit, document));
		await receive({ id: 'Ready' });

		const applying = session.applyEdit('e1', 1, [{ op: 'setValues', subject: RdfDataFactory.namedNode(`${EX}s`), predicate: `${EX}p`, values: [{ kind: 'term', term: RdfDataFactory.literal('new') }] }]);

		await settle();
		document.setText(`${PREAMBLE}ex:s ex:p "newer" .\n`);
		loading.finishLoad();
		await applying;

		const snapshots = postedOf(posted, 'DocumentSnapshot');
		const [applied] = postedOf(posted, 'EditApplied');

		expect(applied.version).toBe(2);
		expect(snapshots[snapshots.length - 1].snapshot.version).toBe(3);
		expect(posted.indexOf(snapshots[snapshots.length - 1])).toBeLessThan(posted.indexOf(applied));
	});

	it('keeps the snapshot when neither the document nor the store changed', async () => {
		const loading = registerLoadingServices();
		const { posted, receive } = await createSession('ex:A ex:p "x" .\n', undefined, loading.services);

		await receive({ id: 'Ready' });

		loading.deliver();
		await settle();

		expect(postedOf(posted, 'DocumentSnapshot')).toHaveLength(1);
	});

	it('rebuilds the snapshot of the same document when its language changes, and only then', async () => {
		const loading = registerLoadingServices();
		const { posted, receive, context } = await createSession('ex:A ex:p "x" .\n', undefined, loading.services);

		await receive({ id: 'Ready' });

		loading.changeLanguage();
		await settle();

		expect(postedOf(posted, 'DocumentSnapshot')).toHaveLength(1);

		context.activeLanguageTag = 'de';
		loading.changeLanguage();
		await settle();

		const snapshots = postedOf(posted, 'DocumentSnapshot');

		expect(snapshots).toHaveLength(2);
		expect(snapshots[1].snapshot.activeLanguage).toBe('de');
	});

	it('numbers every snapshot it builds and delivers the statements for the current one', async () => {
		const loading = registerLoadingServices();
		const { posted, receive, context } = await createSession('ex:A ex:p "x" .\n', undefined, loading.services);

		await receive({ id: 'Ready' });

		context.activeLanguageTag = 'de';
		loading.changeLanguage();
		await settle();
		await receive({ id: 'ResourceRequest', resources: [RdfDataFactory.namedNode(`${EX}A`)] });

		const [first, second] = postedOf(posted, 'DocumentSnapshot').map(message => message.snapshot);

		expect(second.version).toBe(first.version);
		expect(second.revision).toBeGreaterThan(first.revision);
		expect(postedOf(posted, 'ResourceResponse')[0].revision).toBe(second.revision);
	});

	it('reads the document in the language chosen in the menu, as the language selection does, built once', async () => {
		const loading = registerLoadingServices();
		const { posted, receive, context } = await createSession('ex:A ex:p "x"@en, "y"@de .\n', undefined, loading.services);

		await receive({ id: 'Ready' });
		await receive({ id: 'ChooseLanguage', choice: { kind: 'language', language: 'de' } });

		const snapshots = postedOf(posted, 'DocumentSnapshot').map(message => message.snapshot);

		expect(context.activeLanguageTag).toBe('de');
		expect(postedOf(posted, 'LanguagePicked')).toEqual([{ id: 'LanguagePicked', allLanguages: false }]);
		expect(snapshots.map(snapshot => snapshot.activeLanguage)).toEqual([undefined, 'de']);
	});

	it('tells the webview to show every language when that is chosen, leaving the language of the document', async () => {
		const loading = registerLoadingServices();
		const { posted, receive, context } = await createSession('ex:A ex:p "x"@en, "y"@de .\n', undefined, loading.services);

		await receive({ id: 'Ready' });
		await receive({ id: 'ChooseLanguage', choice: { kind: 'allLanguages' } });

		expect(context.activeLanguageTag).toBeUndefined();
		expect(postedOf(posted, 'LanguagePicked')).toEqual([{ id: 'LanguagePicked', allLanguages: true }]);
		expect(postedOf(posted, 'DocumentSnapshot')).toHaveLength(1);
	});

	it('renames a resource as F2 does, at a prefixed name of it, and tells the webview and the status bar', async () => {
		const { posted, receive, document } = await createSession('ex:A a ex:Class .\nex:B ex:p ex:A .\n');
		const edit = new vscode.WorkspaceEdit();

		edit.replace(document.uri, new vscode.Range(new vscode.Position(2, 3), new vscode.Position(2, 4)), 'Oak');
		edit.replace(vscode.Uri.parse('file:///workspace/other.ttl'), new vscode.Range(new vscode.Position(0, 3), new vscode.Position(0, 4)), 'Oak');

		const executeCommand = vi.spyOn(vscode.commands, 'executeCommand').mockResolvedValueOnce(edit);
		const applyEdit = vi.spyOn(vscode.workspace, 'applyEdit').mockResolvedValueOnce(true);
		const setStatusBarMessage = vi.spyOn(vscode.window, 'setStatusBarMessage');

		await receive({ id: 'Ready' });
		await receive({ id: 'RenameResource', resource: RdfDataFactory.namedNode(`${EX}A`), iri: `${EX}Oak` });

		expect(executeCommand).toHaveBeenCalledWith('vscode.executeDocumentRenameProvider', document.uri, new vscode.Position(2, 3), 'Oak');
		expect(applyEdit).toHaveBeenCalledWith(edit);
		expect(setStatusBarMessage).toHaveBeenCalledWith('Renamed ex:A to ex:Oak: 2 references updated in 2 files.', expect.any(Number));
		expect(postedOf(posted, 'ResourceRenamed')).toEqual([{ id: 'ResourceRenamed', resource: RdfDataFactory.namedNode(`${EX}A`), renamed: RdfDataFactory.namedNode(`${EX}Oak`) }]);
	});

	it('renames a resource written as an IRI reference in its local part, before the closing bracket', async () => {
		const { receive, document } = await createSession('<http://other.org/ns#Thing> a ex:Class .\n');
		const edit = new vscode.WorkspaceEdit();

		edit.replace(document.uri, new vscode.Range(new vscode.Position(2, 21), new vscode.Position(2, 26)), 'Oak');

		const executeCommand = vi.spyOn(vscode.commands, 'executeCommand').mockResolvedValueOnce(edit);

		vi.spyOn(vscode.workspace, 'applyEdit').mockResolvedValueOnce(true);

		await receive({ id: 'Ready' });
		await receive({ id: 'RenameResource', resource: RdfDataFactory.namedNode('http://other.org/ns#Thing'), iri: 'http://other.org/ns#Oak' });

		expect(executeCommand).toHaveBeenCalledWith('vscode.executeDocumentRenameProvider', document.uri, new vscode.Position(2, '<http://other.org/ns#Thing>'.length - 2), 'Oak');
	});

	it('renames nothing to an IRI of another namespace, to a local part that cannot be written as it is, or to the same IRI', async () => {
		const { posted, receive } = await createSession('ex:A a ex:Class .\n');
		const executeCommand = vi.spyOn(vscode.commands, 'executeCommand');
		const showErrorMessage = vi.spyOn(vscode.window, 'showErrorMessage');

		await receive({ id: 'Ready' });
		await receive({ id: 'RenameResource', resource: RdfDataFactory.namedNode(`${EX}A`), iri: 'http://other.org/ns#A' });
		await receive({ id: 'RenameResource', resource: RdfDataFactory.namedNode(`${EX}A`), iri: `${EX}an oak` });
		await receive({ id: 'RenameResource', resource: RdfDataFactory.namedNode(`${EX}A`), iri: `${EX}A` });

		expect(showErrorMessage).toHaveBeenCalledTimes(2);
		expect(executeCommand).not.toHaveBeenCalledWith('vscode.executeDocumentRenameProvider', expect.anything(), expect.anything(), expect.anything());
		expect(postedOf(posted, 'ResourceRenamed')).toEqual([]);
	});

	it('renames to an IRI the label row offers only where no resource is defined under it yet', async () => {
		const { posted, receive } = await createSession('ex:A a ex:Class .\nex:B a ex:Class .\n');
		const executeCommand = vi.spyOn(vscode.commands, 'executeCommand');
		const showErrorMessage = vi.spyOn(vscode.window, 'showErrorMessage');

		await receive({ id: 'Ready' });
		await receive({ id: 'RenameResource', resource: RdfDataFactory.namedNode(`${EX}A`), iri: `${EX}B`, onlyIfFree: true });

		expect(showErrorMessage).toHaveBeenCalledWith('ex:A cannot be renamed to ex:B: a resource is defined under that IRI already.');
		expect(executeCommand).not.toHaveBeenCalledWith(RENAME_PROVIDER, expect.anything(), expect.anything(), expect.anything());
		expect(postedOf(posted, 'ResourceRenamed')).toEqual([]);
	});

	it('names a new class after the label it is given, in the edit that gives the label, as one undo step', async () => {
		const relabelled = await relabel('ex:NewResource a owl:Class .\n', 'NewResource', RdfDataFactory.literal('Apple tree', 'en'));

		expect(relabelled.renamedTo).toEqual(['AppleTree']);
		expect(relabelled.edits).toBe(1);
		expect(relabelled.text).toContain('ex:AppleTree a owl:Class');
		expect(relabelled.text).toContain('rdfs:label "Apple tree"@en');
		expect(relabelled.renamed).toEqual([{ id: 'ResourceRenamed', resource: RdfDataFactory.namedNode(`${EX}NewResource`), renamed: RdfDataFactory.namedNode(`${EX}AppleTree`) }]);
		expect(relabelled.status).toEqual(['Renamed ex:NewResource to ex:AppleTree: 1 reference updated.']);
	});

	it('names a new property in camelCase, a numbered new resource alike', async () => {
		expect((await relabel('ex:NewResource2 a owl:ObjectProperty .\n', 'NewResource2', RdfDataFactory.literal('has part', 'en'))).renamedTo).toEqual(['hasPart']);
	});

	it('leaves an IRI that is in use when the label changes, and a new resource that is neither a class nor a property', async () => {
		const relabelled = await relabel('ex:AppleTree a owl:Class ; rdfs:label "Apple tree"@en .\n', 'AppleTree', RdfDataFactory.literal('Oak tree', 'en'));

		expect(relabelled.renamedTo).toEqual([]);
		expect(relabelled.text).toContain('ex:AppleTree a owl:Class ; rdfs:label "Oak tree"@en');
		expect(relabelled.renamed).toEqual([]);
		expect((await relabel('ex:NewResource a ex:Tree .\n', 'NewResource', RdfDataFactory.literal('Oak', 'en'))).renamedTo).toEqual([]);
	});

	it('keeps the IRI of a new resource where a resource is defined under the IRI its label gives, and tells why', async () => {
		const relabelled = await relabel('ex:AppleTree a owl:Class .\nex:NewResource a owl:Class .\n', 'NewResource', RdfDataFactory.literal('Apple tree', 'en'));

		expect(relabelled.renamedTo).toEqual([]);
		expect(relabelled.text).toContain('ex:NewResource a owl:Class');
		expect(relabelled.status).toEqual(['ex:NewResource keeps its IRI: ex:AppleTree is already defined.']);
	});

	it('gives the statements of a blank node written inside a resource its card header', async () => {
		const testSession = await createSession('ex:A ex:p [ a ex:Shape ; ex:q "x" ; ex:r "y" ] .\n');

		await testSession.receive({ id: 'Ready' });

		const [cardBody] = await requestStatements(testSession, [RdfDataFactory.namedNode(`${EX}A`)]);
		const node = cardBody.predicates[0].values[0].term as BlankNode;

		expect(lastResponseOf(testSession).cardHeaders).toEqual([]);

		await requestStatements(testSession, [node]);

		expect(lastResponseOf(testSession).cardHeaders?.map(cardHeader => cardHeader.subject)).toEqual([node]);
	});

	it('removes a resource with its statements once the user confirms it, as one edit, and leaves the statements that refer to it', async () => {
		const { session, document, receive } = await createSession('ex:A a ex:C ;\n\tex:p [ ex:q "x" ] .\n\nex:B ex:r ex:A .\n');
		const applyEdit = vi.spyOn(vscode.workspace, 'applyEdit').mockImplementation(async edit => applyWorkspaceEditTo(edit, document));
		const showWarningMessage = vi.spyOn(vscode.window, 'showWarningMessage').mockResolvedValueOnce('Remove' as never);

		await receive({ id: 'Ready' });

		expect(await session.removeResource(RdfDataFactory.namedNode(`${EX}A`))).toBe(true);
		expect(showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('Remove'), expect.objectContaining({ modal: true }), 'Remove');
		expect(applyEdit).toHaveBeenCalledOnce();
		expect(document.getText()).not.toContain('ex:A a');
		expect(document.getText()).not.toContain('ex:q');
		expect(document.getText()).toContain('ex:B ex:r ex:A .');
	});

	it('removes nothing when the user does not confirm it', async () => {
		const { session, document, receive } = await createSession('ex:A a ex:C .\n');
		const text = document.getText();
		const applyEdit = vi.spyOn(vscode.workspace, 'applyEdit');

		vi.spyOn(vscode.window, 'showWarningMessage').mockResolvedValueOnce(undefined);
		await receive({ id: 'Ready' });

		expect(await session.removeResource(RdfDataFactory.namedNode(`${EX}A`))).toBe(false);
		expect(applyEdit).not.toHaveBeenCalled();
		expect(document.getText()).toBe(text);
	});

	it('copies a resource as the Turtle its block is written in, and cuts it without asking', async () => {
		const { document, receive } = await createSession('ex:A a ex:C ;\n\tex:p "x" .\n\nex:B a ex:C .\n');
		const writeText = vi.spyOn(vscode.env.clipboard, 'writeText');
		const showWarningMessage = vi.spyOn(vscode.window, 'showWarningMessage');

		vi.spyOn(vscode.workspace, 'applyEdit').mockImplementation(async edit => applyWorkspaceEditTo(edit, document));
		await receive({ id: 'Ready' });
		await receive({ id: 'CopyResource', resource: RdfDataFactory.namedNode(`${EX}A`), cut: false });

		expect(writeText).toHaveBeenLastCalledWith('ex:A a ex:C ;\n\tex:p "x" .');
		expect(document.getText()).toContain('ex:A a ex:C');

		await receive({ id: 'CopyResource', resource: RdfDataFactory.namedNode(`${EX}B`), cut: true });

		expect(writeText).toHaveBeenLastCalledWith('ex:B a ex:C .');
		expect(showWarningMessage).not.toHaveBeenCalled();
		expect(document.getText()).not.toContain('ex:B');
	});

	it('pastes the Turtle on the clipboard as resources before a resource, and tells when the clipboard holds none', async () => {
		const { document, receive } = await createSession('ex:A a ex:C .\n\nex:B a ex:C .\n');
		const readText = vi.spyOn(vscode.env.clipboard, 'readText').mockResolvedValueOnce('ex:N a ex:C .');
		const showErrorMessage = vi.spyOn(vscode.window, 'showErrorMessage');

		vi.spyOn(vscode.workspace, 'applyEdit').mockImplementation(async edit => applyWorkspaceEditTo(edit, document));
		await receive({ id: 'Ready' });
		await receive({ id: 'PasteResources', position: { before: RdfDataFactory.namedNode(`${EX}B`) } });
		await settle();

		expect(document.getText().indexOf('ex:N a ex:C')).toBeGreaterThan(document.getText().indexOf('ex:A a ex:C'));
		expect(document.getText().indexOf('ex:N a ex:C')).toBeLessThan(document.getText().indexOf('ex:B a ex:C'));

		readText.mockResolvedValueOnce('this is no Turtle');
		await receive({ id: 'PasteResources', position: {} });
		await settle();

		expect(showErrorMessage).toHaveBeenCalledWith('The clipboard holds no Turtle the document can read.');
	});

	it('answers a request for the properties of pasted Turtle with those of its first resource, under the id of the request', async () => {
		const { posted, receive } = await createSession('ex:A a ex:C .\n');

		await receive({ id: 'Ready' });
		await receive({ id: 'ReadPastedProperties', requestId: 7, text: '[] ex:p "x", ex:A .' });

		expect(postedOf(posted, 'PastedProperties')).toEqual([{
			id: 'PastedProperties',
			requestId: 7,
			properties: [{ predicate: `${EX}p`, values: [{ kind: 'term', term: RdfDataFactory.literal('x') }, { kind: 'term', term: RdfDataFactory.namedNode(`${EX}A`) }] }]
		}]);
	});

	it('posts nothing once disposed', async () => {
		const { session, posted } = await createSession('ex:A a ex:Class .\n');

		session.dispose();
		session.revealResource(RdfDataFactory.namedNode(`${EX}A`));

		expect(postedOf(posted, 'ScrollToResource')).toHaveLength(0);
	});
});
