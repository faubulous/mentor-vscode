import { KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { termToString } from 'rdf-string';
import { VscodeTextfield } from '@vscode-elements/elements';
import { useStylesheet, useWebviewMessaging, useWebviewState } from '@src/views/webviews/hooks';
import { useSharedStylesheets } from '@src/views/webviews/hooks/use-shared-stylesheets';
import { BlockList, RevealRequest } from './components/block-list';
import { ContextBar } from './components/context-bar';
import { SearchToolbar } from './components/search-toolbar';
import { DocumentHeader } from './components/document-header';
import { DocumentHeaderToolsProps } from './components/document-header-tools';
import { DocumentTitleRow } from './components/document-title-row';
import { FormErrorBoundary } from './components/form-error-boundary';
import { ResourceTooltip } from './components/resource-tooltip';
import { StatusLine } from './components/status-line';
import { EmptyState, FilterBanner, LoadingState, ProblemState, ReadOnlyBanner } from './components/resource-list-states';
import { DocumentPosition, DocumentProblem, DocumentSnapshot, NamespaceData, ResourceListItemData } from './form-editor-model';
import { FormEditorMessages, FormEditorWebviewMessage } from './form-editor-messages';
import { FormEditorShortcuts } from './form-editor-shortcuts';
import { useBusyResources } from './hooks/use-busy-resources';
import { useDocumentHeaderDraft } from './hooks/use-document-header-draft';
import { useFocusedBlock } from './hooks/use-focused-block';
import { useFocusReport } from './hooks/use-focus-report';
import { runFormEditorCommand } from './hooks/use-form-editor-command';
import { DefinitionModifier } from './form-editor-command';
import { useFormBlocks } from './hooks/use-form-blocks';
import { useKeyboardMode } from './hooks/use-keyboard-mode';
import { useDefinitionModifier } from './hooks/use-definition-modifier';
import { useRenameFocus } from './hooks/use-rename-focus';
import { useLanguagePicker } from './hooks/use-language-picker';
import { useScrolledPast } from './hooks/use-scrolled-past';
import { useUndoRouting } from './hooks/use-undo-routing';
import { handleArrowKey, handleMoveKey } from './components/arrow-key-navigation';
import { EditingHostService } from './services/editing-host-service';
import { ResourceDataService } from './services/resource-data-service';
import { TermSearchService } from './services/term-search-service';
import { FormClipboardService } from './services/form-clipboard-service';
import { ClassExpressionService } from './services/class-expression-service';
import { EditingController } from './state/editing-controller';
import { FormEditorContext, FormEditorContextValue } from './state/form-editor-context';
import { KeyLabels } from './state/key-labels';
import { FormEditorView } from './state/form-editor-view';
import { DocumentSettingsSection } from './state/document-settings-section';
import { useViewMemory } from './hooks/use-view-memory';
import { DocumentSettings, enterDocumentSettings } from './components/document-settings';
import { MetadataSection } from './components/metadata-section';
import { NamespaceList } from './components/namespace-list';
import { focusFirstHeaderControl, focusSettingsButton } from './components/document-header-focus';
import { PersistedViewState, ViewStateChanges } from './state/persisted-view-state';
import { ResourceCardStates } from './state/resource-card-states';
import { NewResourcePosition } from './state/resource-draft';
import { ResourceListFilter, TypeFilter } from './state/resource-list-filter';
import stylesheet from './form-editor.css';

/**
 * The resources of a document not loaded yet, the same array every time.
 */
const NO_RESOURCES: readonly ResourceListItemData[] = [];

/**
 * The namespace declarations of a document not loaded yet, the same array every time.
 */
const NO_NAMESPACES: readonly NamespaceData[] = [];

/**
 * The form based editor for RDF documents: the search toolbar, the header of the document with
 * the controls and the menu of the form, and under it the content, the virtualized list of its
 * resources and comments with the overview ruler, or the document settings, its metadata and the
 * namespaces it declares, which the settings button of the header shows in place of the content.
 * The list of the content stays drawn while the document settings are shown, so it is where it was
 * when the settings close.
 * Where the document can be written, the statements of the cards are edited in place and handed to
 * the host as edits.
 */
function FormEditor(): React.JSX.Element {
	useSharedStylesheets();
	useStylesheet('mentor-form-editor', stylesheet);

	const [snapshot, setSnapshot] = useState<DocumentSnapshot>();
	const [storedViewState, setStoredViewState] = useWebviewState<unknown>(PersistedViewState.INITIAL.toJSON());
	const viewState = useMemo(() => PersistedViewState.read(storedViewState), [storedViewState]);
	const [cardStates, setCardStates] = useState(() => ResourceCardStates.fromOpenCards(PersistedViewState.read(storedViewState).openCards));
	const [filterText, setFilterText] = useState('');
	const [typeFilter, setTypeFilter] = useState<TypeFilter>();
	const [keyLabels, setKeyLabels] = useState(KeyLabels.DEFAULT);
	const [definitionModifier, setDefinitionModifier] = useState<DefinitionModifier>('ctrlCmd');
	const [findOpen, setFindOpen] = useState(false);
	const [findFocusRequest, setFindFocusRequest] = useState(0);
	const [matchIndex, setMatchIndex] = useState<number>();
	const [revealRequest, setRevealRequest] = useState<RevealRequest>();
	const [revealed, setRevealed] = useState<NamedNode | BlankNode>();
	const [rootElement, setRootElement] = useState<HTMLDivElement | null>(null);
	const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);
	const [titleElement, setTitleElement] = useState<HTMLDivElement | null>(null);
	const [rulerElement, setRulerElement] = useState<HTMLDivElement | null>(null);
	const filterRef = useRef<VscodeTextfield>(null);
	const messagingRef = useRef<{ postMessage: (message: FormEditorWebviewMessage) => void } | undefined>(undefined);
	const revealResourceRef = useRef<(resource: NamedNode | BlankNode) => void>(undefined);
	const selectViewRef = useRef<(view: FormEditorView) => void>(undefined);
	const [enterRequest, setEnterRequest] = useState(0);
	const titleScrolledPast = useScrolledPast(scrollElement, titleElement);

	// Every update starts from a state read the current way, whatever an earlier version stored.
	const updateViewState = useCallback((changes: ViewStateChanges) => {
		setStoredViewState((current: unknown) => PersistedViewState.read(current).with(changes).toJSON());
	}, [setStoredViewState]);

	const documentDataService = useMemo(() => new ResourceDataService(resources => messagingRef.current?.postMessage({ id: 'ResourceRequest', resources })), []);
	const storeDataService = useMemo(() => new ResourceDataService(resources => messagingRef.current?.postMessage({ id: 'ResourceRequest', resources, source: 'store' })), []);
	const hostService = useMemo(() => new EditingHostService(message => messagingRef.current?.postMessage(message)), []);
	const controller = useMemo(() => new EditingController(hostService), [hostService]);
	const termSearch = useMemo(() => new TermSearchService(message => messagingRef.current?.postMessage(message)), []);
	const clipboard = useMemo(() => new FormClipboardService(message => messagingRef.current?.postMessage(message)), []);
	const classExpressions = useMemo(() => new ClassExpressionService(message => messagingRef.current?.postMessage(message)), []);
	const focusedBlockId = useFocusedBlock(scrollElement);
	const busyIds = useBusyResources(controller);
	const routeUndo = useUndoRouting(scrollElement);

	useKeyboardMode(rootElement);
	useDefinitionModifier(rootElement, definitionModifier);
	const keepFocusAcrossRename = useRenameFocus(rootElement);

	const onMessage = useCallback((message: FormEditorMessages) => {
		// The answers to the requests of the pickers, fields and boxes are the services', whatever they are.
		if (termSearch.accept(message) || clipboard.accept(message) || classExpressions.accept(message)) {
			return;
		}

		switch (message.id) {
			case 'DocumentSnapshot':
				documentDataService.setSnapshot(message.snapshot.version, message.snapshot.revision);
				storeDataService.setSnapshot(message.snapshot.version, message.snapshot.revision);
				setSnapshot(message.snapshot);
				break;
			case 'ResourceResponse':
				(message.source === 'store' ? storeDataService : documentDataService).accept(message.revision, message.cardBodies, message.missing, message.cardHeaders);
				break;
			case 'EditApplied':
			case 'EditRejected':
				hostService.accept(message);
				break;
			case 'ScrollToResource':
				revealResourceRef.current?.(message.resource);
				break;
			case 'FilterResources':
				setTypeFilter({ label: message.label, resourceKeys: new Set(message.resources.map(resource => termToString(resource))) });
				setFindOpen(true);
				selectViewRef.current?.('content');
				break;
			case 'ResourceRenamed':
				keepFocusAcrossRename(termToString(message.resource), termToString(message.renamed));
				setCardStates(current => current.renamed(termToString(message.resource), termToString(message.renamed)));
				break;
			case 'LanguagePicked':
				updateViewState({ allLanguages: message.allLanguages || undefined });
				break;
			case 'RunCommand':
				if (message.command === 'showContent' || message.command === 'showDocumentSettings') {
					selectViewRef.current?.(message.command === 'showContent' ? 'content' : 'settings');
					setEnterRequest(current => current + 1);
				} else {
					runFormEditorCommand(message.command);
				}
				break;
			case 'Keybindings':
				setKeyLabels(new KeyLabels(message.keybindings));
				setDefinitionModifier(message.definitionModifier);
				break;
			default:
				break;
		}
	}, [documentDataService, storeDataService, hostService, termSearch, clipboard, classExpressions, updateViewState, keepFocusAcrossRename]);

	const messaging = useWebviewMessaging<FormEditorMessages>(onMessage);

	useEffect(() => {
		messagingRef.current = messaging;
		messaging?.postMessage({ id: 'Ready' });
	}, [messaging]);

	const post = useCallback((message: FormEditorWebviewMessage) => messagingRef.current?.postMessage(message), []);
	const reportFocus = useCallback((focused: boolean) => messaging?.postMessage({ id: 'FocusChanged', focused }), [messaging]);

	useFocusReport(messaging ? reportFocus : undefined);

	// The open cards belong to a document: when the webview is reused for another, they are dropped.
	const documentUri = snapshot?.uri;

	useEffect(() => {
		if (documentUri !== undefined && viewState.documentUri !== documentUri) {
			setCardStates(ResourceCardStates.NONE);
			setTypeFilter(undefined);
			updateViewState({ documentUri, openCards: [], view: undefined, section: undefined });
		}
		// Only when the document changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [documentUri]);

	// The open cards are remembered as they change.
	useEffect(() => {
		const openCards = cardStates.openCards();

		if (!_sameKeys(viewState.openCards, openCards)) {
			updateViewState({ openCards });
		}
	}, [cardStates, viewState.openCards, updateViewState]);

	const handleToggle = useCallback((resource: NamedNode | BlankNode) => {
		const key = termToString(resource);

		if (cardStates.stateOf(key).open === 'collapsed') {
			documentDataService.request([resource]);
		}

		setRevealed(undefined);
		setCardStates(current => current.toggle(key));
	}, [cardStates, documentDataService]);

	const declarationsHidden = viewState.hideExternalDeclarations === true;
	const listFilter = useMemo(() => new ResourceListFilter({ text: filterText, type: typeFilter, hideExternalDeclarations: declarationsHidden }), [filterText, typeFilter, declarationsHidden]);
	const filtering = listFilter.hasText || typeFilter !== undefined;
	const visibleResources = useMemo(() => listFilter.apply(snapshot?.resources ?? []), [listFilter, snapshot?.resources]);
	const documentTerm = snapshot?.documentResource;
	const documentResource = useMemo(() => snapshot?.resources.find(resource => documentTerm?.equals(resource.subject)), [snapshot?.resources, documentTerm]);
	const headerDraft = useDocumentHeaderDraft({ documentResource: documentTerm, resources: snapshot?.resources ?? NO_RESOURCES, namespaces: snapshot?.namespaces ?? NO_NAMESPACES, editing: controller });

	// The resource describing the document heads the form; every other resource is a card.
	const listed = useMemo(() => visibleResources.filter(resource => !documentTerm?.equals(resource.subject)), [visibleResources, documentTerm]);
	const blocks = useFormBlocks(listed, snapshot?.trailingComments ?? [], filtering);

	const handleToggleExternalDeclarations = useCallback(() => {
		updateViewState({ hideExternalDeclarations: declarationsHidden ? undefined : true });
	}, [updateViewState, declarationsHidden]);

	const inferredHidden = viewState.hideInferred === true;
	const oneLine = viewState.oneLine === true;

	const handleOneLineChange = useCallback((changed: boolean) => {
		updateViewState({ oneLine: changed ? true : undefined });
	}, [updateViewState]);

	const view = viewState.view ?? 'content';

	const handleViewChange = useCallback((changed: FormEditorView) => {
		updateViewState({ view: changed === 'content' ? undefined : changed });
	}, [updateViewState]);

	const viewMemory = useViewMemory(view, handleViewChange, scrollElement);

	selectViewRef.current = viewMemory.select;

	const enterSettings = useCallback((): boolean => enterDocumentSettings(scrollElement), [scrollElement]);

	const handleToggleSettings = useCallback(() => {
		viewMemory.select(view === 'settings' ? 'content' : 'settings');
	}, [view, viewMemory]);

	// Escape in the document settings returns to the content, and the focus to the settings button.
	const handleCloseSettings = useCallback(() => {
		viewMemory.select('content');
		focusSettingsButton(scrollElement);
	}, [viewMemory, scrollElement]);

	// The commands that show a view put the focus into it: into the document settings at their list
	// of sections, and into the content where it had the focus, or else at its first card, as
	// Ctrl+↓ from the header goes there.
	useEffect(() => {
		if (enterRequest === 0 || (view === 'settings' ? enterSettings() : viewMemory.focusRemembered())) {
			return;
		}

		if (focusFirstHeaderControl(scrollElement)) {
			runFormEditorCommand('focusNextRow');
		}
		// Only when a command asks for it.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [enterRequest]);

	const section = viewState.section ?? 'metadata';

	// Whether the metadata is asked to put the focus into the title, as a click on the title of the header asks.
	const [titleFocusRequested, setTitleFocusRequested] = useState(false);

	const handleEditTitle = useCallback(() => {
		viewMemory.select('settings');
		updateViewState({ section: undefined });
		setTitleFocusRequested(true);
	}, [viewMemory, updateViewState]);

	const handleTitleFocused = useCallback(() => setTitleFocusRequested(false), []);

	const handleSectionChange = useCallback((changed: DocumentSettingsSection) => {
		updateViewState({ section: changed === 'metadata' ? undefined : changed });
	}, [updateViewState]);

	const handleToggleInferred = useCallback(() => {
		updateViewState({ hideInferred: inferredHidden ? undefined : true });
	}, [updateViewState, inferredHidden]);

	const handleRevealResource = useCallback((resource: NamedNode | BlankNode) => {
		// A resource the filter leaves out is revealed among all of them, hidden declarations included.
		if (!visibleResources.some(visible => visible.subject.equals(resource))) {
			setTypeFilter(undefined);
			setFilterText('');
			updateViewState({ hideExternalDeclarations: undefined });
		}

		// The resource describing the document is revealed in the metadata of the document settings.
		if (documentTerm?.equals(resource)) {
			selectViewRef.current?.('settings');
			updateViewState({ section: undefined });

			return;
		}

		// The card is marked rather than opened: what it holds is the reader's to open.
		setRevealed(resource);
		selectViewRef.current?.('content');
		setRevealRequest({ resource });
	}, [visibleResources, updateViewState, documentTerm]);

	revealResourceRef.current = handleRevealResource;

	const formMenuItems = useMemo(() => [
		{ label: declarationsHidden ? 'Show External Declarations' : 'Hide External Declarations', onSelect: handleToggleExternalDeclarations },
		{ label: inferredHidden ? 'Show Inferred Statements' : 'Hide Inferred Statements', onSelect: handleToggleInferred }
	], [declarationsHidden, inferredHidden, handleToggleExternalDeclarations, handleToggleInferred]);

	const handleRevealInTextEditor = useCallback((line: number, character: number) => post({ id: 'RevealInTextEditor', position: { line, character } }), [post]);
	const handleOpenTextEditor = useCallback(() => post({ id: 'ExecuteCommand', command: 'mentor.command.openTextEditor' }), [post]);
	const handleOpenExternal = useCallback((iri: string) => post({ id: 'ExecuteCommand', command: 'vscode.open', args: [iri] }), [post]);
	const handleGoToDefinition = useCallback((iri: string) => post({ id: 'ExecuteCommand', command: 'mentor.command.revealDefinition', args: [iri, { scope: 'workspace' }] }), [post]);
	const handleRenameResource = useCallback((resource: NamedNode, iri: string, onlyIfFree?: boolean) => post({ id: 'RenameResource', resource, iri, ...(onlyIfFree ? { onlyIfFree } : {}) }), [post]);
	const handleRemoveResource = useCallback((resource: NamedNode | BlankNode) => post({ id: 'RemoveResource', resource }), [post]);
	const handleRevealProblem = useCallback((problem: DocumentProblem) => handleRevealInTextEditor(problem.line, problem.character), [handleRevealInTextEditor]);
	const handleRevealPosition = useCallback((position: DocumentPosition) => handleRevealInTextEditor(position.line, position.character), [handleRevealInTextEditor]);
	const handleRevealOffset = useCallback((version: number, offset?: number) => post({ id: 'RevealOffset', version, offset }), [post]);
	const handleShowUsages = useCallback((position: DocumentPosition) => post({ id: 'ShowUsages', position }), [post]);
	const handlePasteResources = useCallback((position: NewResourcePosition) => post({ id: 'PasteResources', position }), [post]);

	// A new text or token narrows the list anew, and the steps start over.
	useEffect(() => setMatchIndex(undefined), [filterText, typeFilter]);

	// The search toolbar takes the focus when it opens, and again whenever Ctrl+F asks for it.
	useEffect(() => {
		const field = filterRef.current;

		if (findFocusRequest > 0 && field) {
			void field.updateComplete.then(() => field.focus());
		}
	}, [findFocusRequest]);

	const handleStepMatch = useCallback((step: 1 | -1) => {
		if (listed.length === 0) {
			return;
		}

		const next = matchIndex === undefined ? (step > 0 ? 0 : listed.length - 1) : (matchIndex + step + listed.length) % listed.length;

		setMatchIndex(next);
		handleRevealResource(listed[next].subject);
	}, [listed, matchIndex, handleRevealResource]);

	const handleClearFilter = useCallback(() => {
		setFilterText('');
		setTypeFilter(undefined);
	}, []);

	const handleCloseFind = useCallback(() => {
		setFindOpen(false);
		setFilterText('');
		setTypeFilter(undefined);
		scrollElement?.focus();
	}, [scrollElement]);

	// Undo in a field undoes its typing, elsewhere the document; Ctrl+F opens the find of the form;
	// the arrows move the focus between the rows and their cells at the edges of a text, and
	// Shift+↑ and Shift+↓ move rows and cards without selecting text.
	const handleKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
		if (routeUndo(event) || handleArrowKey(event.nativeEvent) || handleMoveKey(event.nativeEvent)) {
			return;
		}

		if (FormEditorShortcuts.Find.matches(event)) {
			event.preventDefault();
			// Find searches the resources of the content.
			selectViewRef.current?.('content');
			setFindOpen(true);
			setFindFocusRequest(current => current + 1);
		}
	}, [routeUndo]);

	const { languageFilter, pickerProps } = useLanguagePicker(snapshot, viewState, post);

	// The controls of the form, which the title row of the header ends with and the running head repeats.
	const headerTools: DocumentHeaderToolsProps = {
		documentResource,
		languages: pickerProps,
		formMenuItems,
		settingsOpen: view === 'settings',
		onToggleSettings: handleToggleSettings,
		density: { oneLine, onChange: handleOneLineChange }
	};

	// Nothing is edited in a document that cannot be written back.
	const editable = snapshot !== undefined && snapshot.readOnly === undefined;

	// The card holding the focus, and those whose writes are not done, stay mounted while they are
	// scrolled out of view.
	const pinnedIds = useMemo(() => new Set([...busyIds, ...(focusedBlockId !== undefined ? [focusedBlockId] : [])]), [busyIds, focusedBlockId]);

	const context: FormEditorContextValue = useMemo(() => ({
		readOnly: !editable,
		editing: editable ? controller : undefined,
		termSearch,
		clipboard,
		classExpressions,
		namespaces: snapshot?.namespaces ?? [],
		languageTags: snapshot?.languageTags ?? {},
		languageFilter,
		showInferred: !inferredHidden,
		oneLine,
		resources: snapshot?.resources,
		labelPredicates: snapshot?.labelPredicates,
		markdownPredicates: snapshot?.markdownPredicates,
		onRemoveResource: handleRemoveResource,
		onRevealResource: handleRevealResource,
		onOpenExternal: handleOpenExternal,
		onGoToDefinition: handleGoToDefinition,
		definitionModifier,
		onRenameResource: handleRenameResource,
		onRevealInTextEditor: handleRevealPosition,
		onShowUsages: handleShowUsages,
		onRevealOffset: handleRevealOffset,
		onPasteResources: editable ? handlePasteResources : undefined,
		revealedResource: revealed,
		filterText,
		keyLabels
	}), [snapshot, keyLabels, definitionModifier, editable, controller, termSearch, clipboard, classExpressions, languageFilter, inferredHidden, oneLine, handleRevealResource, handleOpenExternal, handleGoToDefinition, handleRenameResource, handleRevealPosition, handleShowUsages, handleRevealOffset, handlePasteResources, handleRemoveResource, revealed, filterText]);

	if (!snapshot) {
		return (
			<div className="form-editor">
				<LoadingState />
			</div>
		);
	}

	const blocking = snapshot.readOnly !== undefined && snapshot.resources.length === 0;

	return (
		<FormEditorContext.Provider value={context}>
			<div ref={setRootElement} className={`form-editor${oneLine ? ' is-one-line' : ''}${view === 'content' ? '' : ' is-settings-view'}`} onKeyDown={handleKeyDown}>
				{snapshot.readOnly && !blocking && <ReadOnlyBanner readOnly={snapshot.readOnly} onOpenTextEditor={handleOpenTextEditor} />}
				{blocking && snapshot.readOnly
					? <ProblemState readOnly={snapshot.readOnly} problems={snapshot.problems} onRevealProblem={handleRevealProblem} onOpenTextEditor={handleOpenTextEditor} />
					: (
						<FormErrorBoundary onOpenTextEditor={handleOpenTextEditor} resetKey={snapshot.version}>
							<div className="form-editor-body">
								{findOpen && (
									<SearchToolbar
										text={filterText}
										onChange={setFilterText}
										token={typeFilter?.label}
										onClearToken={() => setTypeFilter(undefined)}
										matchCount={listed.length}
										matchIndex={matchIndex}
										onPrevious={() => handleStepMatch(-1)}
										onNext={() => handleStepMatch(1)}
										onClose={handleCloseFind}
										fieldRef={filterRef}
									/>
								)}
								<div className="form-editor-ruler" ref={setRulerElement} />
								<div className="form-editor-scroll" ref={setScrollElement} tabIndex={-1}>
									<ContextBar visible={titleScrolledPast}>
										<DocumentTitleRow
											fileName={snapshot.fileName}
											dataService={documentDataService}
											tools={headerTools}
											compact
											titleTooltip="Back to the top"
											onTitleClick={() => scrollElement?.scrollTo({ top: 0, behavior: 'smooth' })}
										/>
									</ContextBar>
									<div className="form-editor-content">
										<DocumentHeader
											fileName={snapshot.fileName}
											documentResource={documentResource}
											dataService={documentDataService}
											{...headerTools}
											onEditTitle={handleEditTitle}
											titleRef={setTitleElement}
											onEnterSettings={enterSettings}
										/>
										<div ref={viewMemory.panelRef} className="form-editor-view">
											<div className={`form-editor-content-view${view === 'content' ? '' : ' is-hidden-view'}`}>
												{filtering && editable && <FilterBanner filter={filterText || typeFilter?.label || ''} onClear={handleClearFilter} />}
												{snapshot.resources.length === 0
													? <EmptyState onOpenTextEditor={handleOpenTextEditor} />
													: (
														<BlockList
															blocks={blocks}
															dataService={documentDataService}
															scrollElement={scrollElement}
															cardStates={cardStates}
															pinnedIds={pinnedIds}
															busyIds={busyIds}
															onToggle={handleToggle}
															revealRequest={revealRequest}
															rulerElement={rulerElement}
															filtering={filtering}
														/>
													)}
											</div>
											{view === 'settings' && (
												<DocumentSettings
													section={section}
													onSectionChange={handleSectionChange}
													onClose={handleCloseSettings}
													scrollElement={scrollElement}
													sections={{
														metadata: <MetadataSection fileName={snapshot.fileName} documentResource={documentResource} dataService={documentDataService} draft={headerDraft} focusTitle={titleFocusRequested} onTitleFocused={handleTitleFocused} />,
														namespaces: <NamespaceList namespaces={snapshot.namespaces} editing={editable ? controller : undefined} version={snapshot.version} />
													}}
												/>
											)}
										</div>
									</div>
								</div>
							</div>
						</FormErrorBoundary>
					)}
				{!blocking && <StatusLine />}
				<ResourceTooltip storeDataService={storeDataService} />
			</div>
		</FormEditorContext.Provider>
	);
}

/**
 * Indicate whether two lists of keys hold the same keys in the same order.
 * @param first The first list.
 * @param second The second list.
 * @returns `true` when they are the same.
 */
function _sameKeys(first: readonly string[], second: readonly string[]): boolean {
	return first.length === second.length && first.every((key, index) => key === second[index]);
}

const root = createRoot(document.getElementById('root')!);
root.render(<FormEditor />);
